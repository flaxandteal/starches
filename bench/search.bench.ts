import { bench } from "vitest";
import Flatbush from "flatbush";
import { FlatbushManager } from "../assets/fbwrapper";
import { BBOX, syntheticPoints } from "./synthetic";

globalThis.fetch = (() => Promise.reject(new Error("no network in bench"))) as typeof fetch;
document.body.innerHTML = '<div id="filter-warning"></div>';

const points = syntheticPoints();
const index = new Flatbush(points.length);
for (const p of points) index.add(p.x, p.y, p.x, p.y);
index.finish();

const fb = new FlatbushManager();
fb.index = index;
fb.locs = points.map((p) => [p.hash, p.x, p.y]) as unknown as Array<[number, number]>;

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
