import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import { brand, type IndexContext, type Indexer } from "@starches/contracts";

import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

// The flag is read when the config module loads, so it is set before any builder module is imported.
process.env.FOR_ARCHES = "true";
const { plannedIndexers, spatialEmitter } = await import("../../src/emitters");
const { cardsEmitter } = await import("../../src/emitters/cards");
const { buildManifest } = await import("../../src/manifest");
const { runEmitters } = await import("../../src/run-emitters");
const { cli_etl, cli_index } = await import("../../src/cli/index");

const outDirs: string[] = [];
afterAll(() => outDirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

const ctx = (): Omit<IndexContext, "config"> => ({
  outDir: tempOutDir(), workDir: ".", includePrivate: false, minify: false, warn: () => {}, shared: {},
  preindex: { assetMetadata: [], registriesSet: new Set() }, permittedModels: [], filterNames: [],
});

const planned = (...indexers: Indexer[]) => indexers.map((indexer) => ({ key: indexer.name, indexer, config: {} }));

async function* noEntries() {}

function tempOutDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "run-emitters-"));
  outDirs.push(dir);
  return dir;
}

const stub = (name: string, outputs: object, seen: string[] = [], requires: string[] = []): Indexer => ({
  name,
  formatVersion: 1,
  configSchema: {},
  requires,
  async build() {
    seen.push(name);
    return { outputs, files: { [name]: `${name}.json` }, client: { from: name } };
  },
});

describe("runEmitters", () => {
  it("runs the emitters in order and merges what they return", async () => {
    const seen: string[] = [];
    const outputs = await runEmitters(noEntries(), planned(
      stub("a", { text: { path: "pagefind" } }, seen),
      stub("b", { features: { path: "fgb/global-assets.fgb" } }, seen),
    ), ctx());
    expect(seen).toEqual(["a", "b"]);
    expect(Object.keys(outputs)).toEqual(["text", "features"]);
  });

  it("an emitter list without spatial gives a manifest with no spatial or features", async () => {
    const emitted = await runEmitters(noEntries(), planned(stub("pagefind", { text: { path: "pagefind" } })), ctx());
    const { outputs } = buildManifest({ models: {}, labels: {}, emitted });
    expect(outputs.text).toEqual({ path: "pagefind" });
    expect(outputs.spatial).toBeUndefined();
    expect(outputs.features).toBeUndefined();
    expect(outputs.registerFeatures).toBeUndefined();
  });

  it("runs an indexer after the ones it requires, whatever the list order", async () => {
    const seen: string[] = [];
    await runEmitters(noEntries(), planned(stub("b", {}, seen, ["a"]), stub("a", {}, seen)), ctx());
    expect(seen).toEqual(["a", "b"]);
  });

  it("fails naming the indexer whose requirement is not in the list", async () => {
    await expect(runEmitters(noEntries(), planned(spatialEmitter({ join: "pagefind" })), ctx()))
      .rejects.toThrow("indexer spatial requires pagefind, which is not being run");
  });

  it("the spatial indexer needs pagefind only when joined to it", () => {
    expect(spatialEmitter().requires).toEqual([]);
    expect(spatialEmitter({ join: "pagefind" }).requires).toEqual(["pagefind"]);
  });

  it("writes indexes.json with the files and client of each indexer", async () => {
    const run = ctx();
    await runEmitters(noEntries(), planned(stub("a", {}), stub("b", {})), run);
    expect(JSON.parse(fs.readFileSync(path.join(run.outDir, "indexes.json"), "utf8"))).toEqual({
      a: { files: { a: "a.json" }, client: { from: "a" } },
      b: { files: { b: "b.json" }, client: { from: "b" } },
    });
  });
});

describe("emitter lists", () => {
  const names = async (forArches: boolean) =>
    (await plannedIndexers({ definitionsDir: "prebuild", siteDir: ".", forArches })).map(({ indexer }) => indexer.name);

  it("a normal build runs search, map layers, then the definitions emitters", async () => {
    expect(await names(false)).toEqual([
      "pagefind", "spatial", "graphs", "reference-data", "resource-indexes", "filter-labels", "page-plans", "cards",
    ]);
  });

  it("an Arches build has no map layers and ends with the business data", async () => {
    expect(await names(true)).toEqual([
      "pagefind", "graphs", "reference-data", "resource-indexes", "filter-labels", "page-plans", "cards", "arches-business-data",
    ]);
  });

  it("an emitter that needs the graphs fails with a message when they have not run", async () => {
    const withPreindex = { ...ctx(), shared: { preindex: { assetMetadata: [], registriesSet: new Set() } } };
    await expect(runEmitters(noEntries(), planned(stub("pagefind", {}), cardsEmitter), withPreindex))
      .rejects.toThrow("needs the graphs emitter to run first");
  });
});

describe("a build with FOR_ARCHES", () => {
  let siteDir: string;

  afterAll(() => {
    delete process.env.FOR_ARCHES;
    removeWorkDirs();
  });

  beforeAll(async () => {
    const workDir = trackedWorkDir();
    await quietly(() => inDir(workDir, async () => {
      for (const name of ["place-public", "place-private", "person"]) {
        await cli_etl(`prebuild/business_data/${name}.json`, undefined, true);
      }
      await cli_index("prebuild", "prebuild/preindex", "docs", true, false);
    }));
    siteDir = path.join(workDir, "docs");
  }, 300000);

  it("writes the chunked business data for Arches", () => {
    const files = fs.readdirSync(path.join(siteDir, "definitions/business_data"));
    expect(files.filter((f) => /^[A-Za-z]+_\d+\.json$/.test(f)).sort()).toEqual(["Person_0.json", "Place_0.json"]);
  });

  it("writes no map layers, and the manifest lists none", () => {
    expect(fs.existsSync(path.join(siteDir, "fgb"))).toBe(false);
    const manifest = JSON.parse(fs.readFileSync(path.join(siteDir, brand.manifestFile), "utf8"));
    expect(Object.keys(manifest.outputs).sort()).toEqual(["cards", "graphs", "recordIndex", "records", "reference", "text"]);
  });
});
