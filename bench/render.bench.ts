// @vitest-environment node
import { bench } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import v8 from "v8";
import vm from "vm";
import { parse, plan } from "../packages/templates/src/index.js";
import { renderPlan, renderSection } from "../packages/templates/src/runtime/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const prebuild = path.join(root, "packages/fixtures/data/prebuild") + "/";
const PLACE_GRAPH = "1878a189-d21a-5c1a-8eb1-e609b97abe70";
const RECORDS: Record<string, string> = {
  "render: place-18 (largest)": "fdf195a2-b920-58cc-9eea-ecf98b31214a",
  "render: place-01 (typical)": "86bec9ce-dd34-558a-8550-de81692b7693",
};

let wasmCalls = 0;
// Alizarin's Node path builds the module with initSync, which calls `new WebAssembly.Instance`.
const NativeInstance = WebAssembly.Instance;
class CountingInstance extends NativeInstance {
  #exports: WebAssembly.Exports;
  constructor(module: WebAssembly.Module, imports?: WebAssembly.Imports) {
    super(module, imports);
    this.#exports = {};
    for (const [name, value] of Object.entries(super.exports)) {
      this.#exports[name] =
        typeof value === "function"
          ? (...args: unknown[]) => {
              wasmCalls++;
              return (value as (...a: unknown[]) => unknown)(...args);
            }
          : value;
    }
  }
  get exports() {
    return this.#exports;
  }
}
WebAssembly.Instance = CountingInstance;

const { client, graphManager, staticStore, RDM, renderers, setWasmURL, initWasm } = await import("alizarin");

const bytes = fs.readFileSync(path.join(root, "node_modules/alizarin/dist/alizarin_bg.wasm"));
setWasmURL("data:application/wasm;base64," + bytes.toString("base64"));
await initWasm();

// The fixture business data has a record with no resourceinstanceid that Alizarin cannot parse, so load only the two benched records.
const source = JSON.parse(fs.readFileSync(prebuild + "business_data/place-public.json", "utf8"));
source.business_data.resources = source.business_data.resources.filter((r: any) =>
  Object.values(RECORDS).includes(r.resourceinstance?.resourceinstanceid)
);
const recordsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bench-render-")), "records.json");
fs.writeFileSync(recordsFile, JSON.stringify(source));

const archesClient = new client.ArchesClientLocal({
  allGraphFile: () => prebuild + "graphs.json",
  graphIdToGraphFile: () => prebuild + "graphs/resource_models/Place.json",
  graphToGraphFile: (g: any) => prebuild + `graphs/resource_models/${g.name}.json`,
  graphIdToResourcesFiles: async function* () {
    yield recordsFile;
  },
  collectionIdToFile: (id: string) => prebuild + `reference_data/collections/${id}.json`,
});
(archesClient as any).fs = fs;
graphManager.archesClient = archesClient;
staticStore.archesClient = archesClient;
RDM.archesClient = archesClient;

await graphManager.initialize({ graphs: null, defaultAllowAllNodegroups: true });
await graphManager.loadGraph(PLACE_GRAPH, true);
for await (const _ of staticStore.loadAll(PLACE_GRAPH)) {
  // loadAll fills the store as it iterates
}

// The options the asset page used to render the whole record for its Handlebars template, without the URL helpers that need a browser.
const renderer = new renderers.MarkdownRenderer({
  conceptValueToUrl: async () => null,
  domainValueToUrl: async () => null,
  resourceReferenceToUrl: async (rr: any) => await rr.getSlug().then((s: string) => s && `?slug=${s}`),
  geojsonToUrl: undefined,
});

const PLANNED_TEMPLATE = `---
model: Place
title: name_value, where name_use_type is Primary, else the first
---
## Overview
### Names {repeats=list}
- Name: name_value, where name_use_type is Primary, else the first
- Other: name_value, the rest
### Address
- Street: street
- Suburb: suburb
- Postcode: postcode
- County: county
### Summary
description, where description_type is Summary
## Details
### Classification
- Types: classification_types
- Register: register
- Related: related_person
`;
const { page, errors } = parse(PLANNED_TEMPLATE);
const planned = plan(page, JSON.parse(fs.readFileSync(prebuild + "graphs/resource_models/Place.json", "utf8")));
if (errors.length || planned.errors.length) throw new Error("bench template does not compile");

const assets: Record<string, any> = {};
const callsPerRender: Record<string, number> = {};
const measures: Record<string, Record<string, number>> = {};
const ITERATIONS = 300;

v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc") as () => void;

async function timed(run: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  await run();
  return performance.now() - start;
}

const median = (times: number[]) => times.sort((a, b) => a - b)[times.length >> 1];

/** Median ms of each function, run alternately so drift in the machine's speed hits all of them equally. */
async function medians(runs: Record<string, () => Promise<unknown>>): Promise<Record<string, number>> {
  const times: Record<string, number[]> = Object.fromEntries(Object.keys(runs).map((key) => [key, []]));
  for (let i = 0; i < 50 + ITERATIONS; i++) {
    for (const [key, run] of Object.entries(runs)) {
      const ms = await timed(run);
      if (i >= 50) times[key].push(ms);
    }
  }
  return Object.fromEntries(Object.entries(times).map(([key, ms]) => [key, median(ms)]));
}

/** Heap kept alive per render once the garbage is collected: what the page holds on to. */
async function retainedKb(run: () => Promise<unknown>): Promise<number> {
  const count = 20;
  const kept: unknown[] = [];
  gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < count; i++) kept.push(await run());
  gc();
  const after = process.memoryUsage().heapUsed;
  void kept.length;
  return (after - before) / count / 1024;
}

async function wasmCallsOf(run: () => Promise<unknown>): Promise<number> {
  await run(); // warm, so the count matches what the bench times
  const before = wasmCalls;
  await run();
  return wasmCalls - before;
}

for (const [name, id] of Object.entries(RECORDS)) {
  assets[name] = await graphManager.getResource(id, false);
  const render = () => renderer.render(assets[name]);
  const renderPlanned = () => renderPlan(assets[name], planned.plan);
  const firstSection = () => renderSection(assets[name], planned.plan, planned.plan.sections[0]);

  callsPerRender[name] = await wasmCallsOf(render);
  callsPerRender[name.replace("render:", "render planned:")] = await wasmCallsOf(renderPlanned);
  const ms = await medians({ render, renderPlanned, firstSection });
  // The current render is one call, so its first content arrives with the whole result.
  measures[`${name}, current`] = {
    "time to first content (ms)": ms.render,
    "time to full render (ms)": ms.render,
    "WASM calls": callsPerRender[name],
    "retained heap (KB)": await retainedKb(render),
  };
  measures[`${name}, planned`] = {
    "time to first content (ms)": ms.firstSection,
    "time to full render (ms)": ms.renderPlanned,
    "WASM calls": callsPerRender[name.replace("render:", "render planned:")],
    "retained heap (KB)": await retainedKb(renderPlanned),
  };
}
const outDir = process.env.BENCH_OUT ?? os.tmpdir();
fs.writeFileSync(path.join(outDir, "wasm-calls.json"), JSON.stringify(callsPerRender, null, 2));
fs.writeFileSync(path.join(outDir, "render-measures.json"), JSON.stringify(measures, null, 2));
console.table(measures);

for (const name of Object.keys(RECORDS)) {
  bench(name, async () => {
    await renderer.render(assets[name]);
  });
  bench(name.replace("render:", "render planned:"), async () => {
    await renderPlan(assets[name], planned.plan);
  });
}
