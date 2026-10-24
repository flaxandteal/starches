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
    return createSpatial(index, rows, urls.featuresUrl);
  } catch (e) {
    console.warn(`Could not load Flatbush: ${e}`);
    return null;
  }
}

/** The lookups over an already-built index (null: FlatGeobuf reads only); pure apart from those range reads. */
export function createSpatial(index: Flatbush | null, rows: SpatialRow[], featuresUrl: string): Spatial {
  let points: Map<string, PointInfo> | null = null;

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
      const records: FeatureRecord[] = [];
      const rect = { minX: bbox[0], minY: bbox[1], maxX: bbox[2], maxY: bbox[3] };
      try {
        for await (const re of fgbDeserialize(featuresUrl, { rect, headerMetaFn: onHeader }) as AsyncIterable<any>) {
          if (!re || !re.geometry) continue;
          records.push({ id: re.id, hash: re.properties?.hash, geometry: re.geometry, properties: re.properties });
        }
      } catch (e) {
        console.warn('Error deserializing FGB features:', e);
      }
      return records;
    },

    async nearest(loc, regcode) {
      const features: any[] = [];
      const rect = {
        minX: loc[0] - NEAREST_RADIUS,
        minY: loc[1] - NEAREST_RADIUS,
        maxX: loc[0] + NEAREST_RADIUS,
        maxY: loc[1] + NEAREST_RADIUS,
      };
      for await (const re of fgbDeserialize(featuresUrl, { rect }) as AsyncIterable<any>) {
        if (!regcode || re.properties.regcode === regcode) features.push(re);
      }
      if (features.length) return nearestPoint(loc, { type: 'FeatureCollection', features } as any);
    },
  };
}
