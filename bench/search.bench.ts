import { bench, vi } from "vitest";
import Flatbush from "flatbush";
import { buildMarkers } from "@starches/map/markers.js";
import { FlatbushManager, createSpatial, filterByPolygon } from "@starches/map";
import { createSearch } from "@starches/pagefind";
import { gzipSync } from "node:zlib";
import { serialize, deserialize } from "flatgeobuf/lib/mjs/geojson.js";
import { decodeFragment } from "../assets/pagefind-fragment";
import { BBOX, fatFeatures, fragmentBytes, slimFeatures, syntheticPoints } from "./synthetic";

const makeSearchQuery = async (url: string) => url;
const host = { searchQuery: makeSearchQuery, loadFragment: async () => ({ url: "", meta: {} }), outputUrl: async (_key: string, fallback: string) => fallback, popupTemplate: Promise.resolve(null), debugWarn: () => {}, debugError: () => {} };
globalThis.fetch = (() => Promise.reject(new Error("no network in bench"))) as typeof fetch;
document.body.innerHTML = '<div id="filter-warning"></div>';

const points = syntheticPoints();
const index = new Flatbush(points.length);
for (const p of points) index.add(p.x, p.y, p.x, p.y);
index.finish();

const fb = new FlatbushManager({ emit: () => {} } as any, host);
fb.spatial = createSpatial(index, points.map((p) => [p.hash, p.regcode, "Church"]), "/fgb/global-assets.fgb");

type Bounds = [number, number, number, number];
const city: Bounds = [-6.0, 54.5, -5.9, 54.6];
const region: Bounds = [-7.0, 54.3, -5.6, 54.95];

// A search result list shaped like search.ts: 500 ids inside the region viewport, 500 outside.
const inside = points.filter((p) => p.x >= region[0] && p.x <= region[2] && p.y >= region[1] && p.y <= region[3]);
const outside = points.filter((p) => p.x < region[0] || p.x > region[2] || p.y < region[1] || p.y > region[3]);
const results = [...inside.slice(0, 500), ...outside.slice(0, 500)].map((p) => ({ id: p.hash }));
fb.filter(region);
const filtered = (fb.__filtered__ as unknown as Set<string>);
if (inside.length < 500 || filtered.size !== inside.length) throw new Error("synthetic data does not fit the bench viewport");

bench("viewport filter: city", () => {
  fb.filter(city);
});

bench("viewport filter: region", () => {
  fb.filter(region);
});

bench("viewport filter: all", () => {
  fb.filter(BBOX);
});

bench("map pan: 10 refilters", () => {
  for (let i = 0; i < 10; i++) {
    const dx = i * 0.05;
    fb.filter([city[0] + dx, city[1], city[2] + dx, city[3]]);
  }
});

bench("search join: 1000 results", () => {
  results.filter((r) => filtered.has(r.id as never));
});

// The JS writer adds no spatial index, so a region read is modelled as a file holding only the region's features.
const MAX_MAP_POINTS = 300;
const toFgb = (features: ReturnType<typeof fatFeatures>) => serialize({ type: "FeatureCollection", features } as never);
const fat = fatFeatures(points);
const slim = slimFeatures(points);
const fatAll = toFgb(fat);
const slimAll = toFgb(slim);
const fatRegion = toFgb(fatFeatures(inside));
const slimRegion = toFgb(slimFeatures(inside));
const fragments = inside.slice(0, MAX_MAP_POINTS).map(fragmentBytes);
const fragmentBytesTotal = fragments.reduce((sum, f) => sum + f.length, 0);
const fatProps = fat[0].properties;

console.table({
  "FGB bytes, all 5,000 points": { fat: fatAll.length, slim: slimAll.length },
  "FGB bytes gzipped, all 5,000 points": { fat: gzipSync(fatAll).length, slim: gzipSync(slimAll).length },
  [`FGB bytes, region viewport (${inside.length} points)`]: { fat: fatRegion.length, slim: slimRegion.length },
  [`marker fragments for the viewport (${fragments.length} requests)`]: { fat: 0, slim: fragmentBytesTotal },
  "bytes per popup card": { fat: 0, slim: fragments[0].length },
  "viewport total bytes": { fat: fatRegion.length, slim: slimRegion.length + fragmentBytesTotal },
});

async function drain(bytes: Uint8Array) {
  let count = 0;
  for await (const _ of deserialize(bytes) as AsyncGenerator) count++;
  return count;
}

// The features file is read once; after that a pan is ten in-memory viewport queries.
const panSpatial = createSpatial(index, points.map((p) => [p.hash, p.regcode, "Church"]), "/fgb/global-assets.fgb",
  (async () => new Response(slimAll)) as unknown as typeof fetch);
await panSpatial.inBounds(BBOX);

bench("map pan: 10 viewport queries", async () => {
  for (let i = 0; i < 10; i++) {
    const dx = i * 0.05;
    await panSpatial.inBounds([region[0] + dx, region[1], region[2] + dx, region[3]]);
  }
});

bench("fgb deserialize: fat", async () => {
  await drain(fatRegion);
});

bench("fgb deserialize: slim", async () => {
  await drain(slimRegion);
});

bench("card: fat props", () => {
  const data = {};
  Object.assign(data, fatProps);
});

bench("card: slim fragment decode", async () => {
  await decodeFragment(fragments[0]);
});

bench("viewport markers: slim fragment decodes", async () => {
  await Promise.all(fragments.map(decodeFragment));
});

const markerResults = (spy: ReturnType<typeof vi.fn>) =>
  inside.slice(0, MAX_MAP_POINTS).map((p) => ({ id: p.hash, data: spy }));
const oldSpy = vi.fn(async () => ({ url: "/asset/", meta: { location: "[0,0]", slug: "s", title: "t", rawContent: "d" } }));
const newSpy = vi.fn();
await buildMarkers({ type: "FeatureCollection", features: [] }, markerResults(oldSpy), undefined, MAX_MAP_POINTS, makeSearchQuery, () => {});
await buildMarkers({ type: "FeatureCollection", features: [] }, markerResults(newSpy), fb, MAX_MAP_POINTS, makeSearchQuery, () => {});
console.table({
  "fragment requests per search (300 results)": { old: oldSpy.mock.calls.length, new: newSpy.mock.calls.length },
});

bench("markers: 300 results from the index", async () => {
  await buildMarkers({ type: "FeatureCollection", features: [] }, markerResults(newSpy), fb, MAX_MAP_POINTS, makeSearchQuery, () => {});
});

const polygon = { type: "Polygon", coordinates: [[[region[0], region[1]], [region[2], region[1]], [region[2], region[3]], [region[0], region[3]], [region[0], region[1]]]] };
const polygonResults = (spy: ReturnType<typeof vi.fn>) => results.map((r) => ({ id: r.id, data: spy }));
const polyOldSpy = vi.fn(async () => ({ meta: { location: "[-6,54.6]" } }));
const polyNewSpy = vi.fn();
const pointOf = (hash: string) => fb.pointOf(hash)?.point;
await filterByPolygon(polygonResults(polyOldSpy), polygon, () => undefined);
await filterByPolygon(polygonResults(polyNewSpy), polygon, pointOf);
console.table({
  "fragment requests per polygon search (1000 results)": { old: polyOldSpy.mock.calls.length, new: polyNewSpy.mock.calls.length },
});

bench("polygon filter: 1000 results from the index", async () => {
  await filterByPolygon(polygonResults(polyNewSpy), polygon, pointOf);
});

const textSearch = createSearch({
  text: { search: async () => ({ results: results.map((r) => ({ id: r.id as string })) }) },
  viewport: { ids: () => filtered, records: async () => null },
  toResult: (record) => record,
  pointOf,
  config: { minSearchLength: 3, minSearchZoom: 10, maxMapPoints: MAX_MAP_POINTS },
  emit: () => {},
});

bench("search run: text, 1000 results in viewport", async () => {
  await textSearch.run("church", undefined, { zoom: 14 });
});
