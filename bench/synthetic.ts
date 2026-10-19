import { gzipSync } from "node:zlib";

export interface SyntheticPoint {
  hash: string;
  x: number;
  y: number;
  regcode: number;
  filters: Record<string, string[]>;
  meta: { title: string; rawContent: string; content: string };
}

export const BBOX: [number, number, number, number] = [-8.2, 54.0, -5.4, 55.3];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic points sized like a Quartz index: rawContent about 590 characters, content about 180. */
export function syntheticPoints(n = 5000, seed = 1): SyntheticPoint[] {
  const rand = mulberry32(seed);
  const words = ["chapel", "harbour", "tower", "mill", "bridge", "quay", "farm", "hall", "church", "lighthouse"];
  const text = (length: number) => {
    let out = "";
    while (out.length < length) out += words[Math.floor(rand() * words.length)] + " ";
    return out.slice(0, length);
  };
  const points: SyntheticPoint[] = [];
  for (let i = 0; i < n; i++) {
    points.push({
      hash: "en_" + Math.floor(rand() * 0xffffffffff).toString(16).padStart(10, "0") + i.toString(16),
      x: BBOX[0] + rand() * (BBOX[2] - BBOX[0]),
      y: BBOX[1] + rand() * (BBOX[3] - BBOX[1]),
      regcode: Math.floor(rand() * 100000),
      filters: { tags: [`register-${Math.floor(rand() * 5)}`] },
      meta: { title: text(30), rawContent: text(590), content: text(180) },
    });
  }
  return points;
}

type Properties = Record<string, unknown>;

function pointFeature(p: SyntheticPoint, properties: Properties) {
  return { type: "Feature" as const, id: p.hash, properties, geometry: { type: "Point" as const, coordinates: [p.x, p.y] } };
}

/** Global FGB features as the builder writes them today: the whole card in every feature. */
export function fatFeatures(points: SyntheticPoint[]) {
  return points.map((p) =>
    pointFeature(p, {
      url: `/asset/?slug=${p.hash}`,
      content: p.meta.content,
      language: "en",
      regcode: p.regcode,
      filters: p.filters,
      meta: { ...p.meta, slug: p.hash, location: JSON.stringify([p.x, p.y]), Category: '["Church"]' },
      category: "Church",
    }),
  );
}

/** Global FGB features with the slimFgb option: hash, regcode, filters and category only. */
export function slimFeatures(points: SyntheticPoint[]) {
  return points.map((p) => pointFeature(p, { hash: p.hash, regcode: p.regcode, filters: p.filters, category: "Church" }));
}

/** A Pagefind fragment as served: gzip of the pagefind_dcd header and the record JSON. */
export function fragmentBytes(p: SyntheticPoint): Uint8Array {
  const record = { url: `/asset/?slug=${p.hash}`, content: p.meta.content, meta: p.meta, filters: p.filters };
  return gzipSync(Buffer.from("pagefind_dcd" + JSON.stringify(record)));
}
