// @vitest-environment node
import { bench } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fileURLToPath } from "url";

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
  graphToGraphFile: (g: any) => prebuild + `graphs/resource_models/${g.name}`,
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

// The template-path options from asset.ts renderAsset, without the URL helpers that need a browser.
const renderer = new renderers.MarkdownRenderer({
  conceptValueToUrl: async () => null,
  domainValueToUrl: async () => null,
  resourceReferenceToUrl: async (rr: any) => await rr.getSlug().then((s: string) => s && `?slug=${s}`),
  geojsonToUrl: undefined,
});

const assets: Record<string, any> = {};
const callsPerRender: Record<string, number> = {};
for (const [name, id] of Object.entries(RECORDS)) {
  assets[name] = await graphManager.getResource(id, false);
  await renderer.render(assets[name]); // warm, so the count matches what the bench times
  const before = wasmCalls;
  await renderer.render(assets[name]);
  callsPerRender[name] = wasmCalls - before;
}
const outDir = process.env.BENCH_OUT ?? os.tmpdir();
fs.writeFileSync(path.join(outDir, "wasm-calls.json"), JSON.stringify(callsPerRender, null, 2));

for (const name of Object.keys(RECORDS)) {
  bench(name, async () => {
    await renderer.render(assets[name]);
  });
}
