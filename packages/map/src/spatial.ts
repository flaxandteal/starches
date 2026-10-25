import Flatbush from 'flatbush';
import { deserialize as fgbDeserialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { nearestPoint } from '@turf/nearest-point';

export type Bbox = [number, number, number, number];
/** One flatbush.json row: [key, regcode, icon category]; the key is a Pagefind hash or a record id, as built. Old builds have no category column. */
export type SpatialRow = [string, number, (string | null)?];
export type PointInfo = { point: [number, number]; category: string | null };
/** A FlatGeobuf feature with a geometry; `id` is the feature id and `hash` is `properties.hash`. */
export interface FeatureRecord {
  id?: string | number;
  hash?: string;
  geometry: unknown;
  properties: Record<string, any>;
}

const NEAREST_RADIUS = 0.03;

export interface Spatial {
  idsInBounds(bbox: Bbox): Set<string>;
  pointOf(key: string): PointInfo | undefined;
  inBounds(bbox: Bbox, onHeader?: (header: { featuresCount: number }) => void): Promise<FeatureRecord[]>;
  nearest(loc: [number, number], regcode?: number): Promise<any>;
}

/** Fetches the Flatbush index and its rows; null if either cannot be loaded. */
export async function loadSpatial(urls: {
  indexUrl: string;
  rowsUrl: string;
  featuresUrl: string;
  fetch: typeof fetch;
}): Promise<Spatial | null> {
  try {
    const indexResponse = await urls.fetch(urls.indexUrl);
    if (!indexResponse.ok) throw new Error(`${urls.indexUrl}: ${indexResponse.status}`);
    const index = Flatbush.from(await indexResponse.arrayBuffer());
    const rowsResponse = await urls.fetch(urls.rowsUrl);
    if (!rowsResponse.ok) throw new Error(`${urls.rowsUrl}: ${rowsResponse.status}`);
    const rows = (await rowsResponse.json()) as SpatialRow[];
    return createSpatial(index, rows, urls.featuresUrl, urls.fetch);
  } catch (e) {
    console.warn(`Could not load Flatbush: ${e}`);
    return null;
  }
}

/** The lookups over an already-built index (null: FlatGeobuf reads only); the features file is fetched once, on first use, and kept. */
export function createSpatial(index: Flatbush | null, rows: SpatialRow[], featuresUrl: string, fetchFeatures: typeof fetch = fetch): Spatial {
  let points: Map<string, PointInfo> | null = null;
  let features: Promise<Features> | null = null;

  function allFeatures() {
    features ??= readFeatures(featuresUrl, fetchFeatures).catch((e) => {
      features = null;
      throw e;
    });
    return features;
  }

  return {
    idsInBounds(bbox) {
      if (!index) return new Set();
      return new Set(index.search(...bbox).map((i) => rows[i][0]));
    },

    pointOf(key) {
      if (!points) {
        const built = new Map<string, PointInfo>();
        if (index && rows.length && rows.every((row) => row.length === 3)) {
          index.search(index.minX, index.minY, index.maxX, index.maxY, (i, x0, y0) => {
            built.set(rows[i][0], { point: [x0, y0], category: rows[i][2] ?? null });
            return false;
          });
        }
        points = built;
      }
      return points.get(key);
    },

    async inBounds(bbox, onHeader) {
      try {
        const all = await allFeatures();
        onHeader?.({ featuresCount: all.count });
        return inRect(all, bbox).map((i) => all.records[i]);
      } catch (e) {
        console.warn('Error deserializing FGB features:', e);
        return [];
      }
    },

    async nearest(loc, regcode) {
      const all = await allFeatures();
      const rect: Bbox = [loc[0] - NEAREST_RADIUS, loc[1] - NEAREST_RADIUS, loc[0] + NEAREST_RADIUS, loc[1] + NEAREST_RADIUS];
      const near = inRect(all, rect)
        .map((i) => all.features[i])
        .filter((re) => !regcode || re.properties.regcode === regcode);
      if (near.length) return nearestPoint(loc, { type: 'FeatureCollection', features: near } as any);
    },
  };
}

interface Features {
  count: number;
  features: any[];
  records: FeatureRecord[];
  /** Over each feature's bbox, the same boxes the file's own R-tree holds. */
  index: Flatbush | null;
}

async function readFeatures(url: string, fetchFeatures: typeof fetch): Promise<Features> {
  const response = await fetchFeatures(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let count = 0;
  const features: any[] = [];
  const headerMetaFn = (header: { featuresCount: number }) => { count = header.featuresCount; };
  for await (const re of fgbDeserialize(bytes, { headerMetaFn }) as AsyncIterable<any>) {
    if (re?.geometry) features.push(re);
  }
  const records = features.map((re) => ({ id: re.id, hash: re.properties?.hash, geometry: re.geometry, properties: re.properties }));
  if (!features.length) return { count, features, records, index: null };
  const index = new Flatbush(features.length);
  for (const re of features) index.add(...geometryBbox(re.geometry));
  index.finish();
  return { count, features, records, index };
}

/** Feature positions in file order, which is the order a ranged read returns them in. */
function inRect({ index }: Features, bbox: Bbox): number[] {
  return index ? index.search(...bbox).sort((a, b) => a - b) : [];
}

function geometryBbox(geometry: any): Bbox {
  const box: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
  const extend = (coords: any) => {
    if (typeof coords[0] !== 'number') {
      for (const inner of coords) extend(inner);
      return;
    }
    box[0] = Math.min(box[0], coords[0]);
    box[1] = Math.min(box[1], coords[1]);
    box[2] = Math.max(box[2], coords[0]);
    box[3] = Math.max(box[3], coords[1]);
  };
  for (const part of geometry.geometries ?? [geometry]) extend(part.coordinates);
  return box;
}
