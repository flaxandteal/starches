import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { brand, type BuildContext, type Emitter } from "@starches/contracts";

import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

// The flag is read when the config module loads, so it is set before any builder module is imported.
process.env.FOR_ARCHES = "true";
const { archesEmitters, defaultEmitters, spatialEmitter } = await import("../../src/emitters");
const { cardsEmitter } = await import("../../src/emitters/cards");
const { buildManifest } = await import("../../src/manifest");
const { runEmitters } = await import("../../src/run-emitters");
const { cli_etl, cli_index } = await import("../../src/cli/index");

const ctx = (): BuildContext => ({
  outDir: "out", workDir: ".", includePrivate: false, minify: false, warn: () => {}, shared: {},
});

async function* noEntries() {}

const stub = (name: string, outputs: object, seen: string[] = []): Emitter => ({
  name,
  formatVersion: 1,
  async emit() {
    seen.push(name);
    return outputs;
  },
});

describe("runEmitters", () => {
  it("runs the emitters in order and merges what they return", async () => {
    const seen: string[] = [];
    const outputs = await runEmitters(noEntries(), [
      stub("a", { text: { path: "pagefind" } }, seen),
      stub("b", { ids: { type: "ids", path: "ids.json", formatVersion: 1 } }, seen),
    ], ctx());
    expect(seen).toEqual(["a", "b"]);
    expect(Object.keys(outputs)).toEqual(["text", "ids"]);
  });

  it("an emitter list without spatial gives a manifest with no spatial or features", async () => {
    const emitted = await runEmitters(noEntries(), [stub("pagefind", { text: { path: "pagefind" } })], ctx());
    const { outputs } = buildManifest({ models: {}, labels: {}, emitted });
    expect(outputs.text).toEqual({ path: "pagefind" });
    expect(outputs.spatial).toBeUndefined();
    expect(outputs.features).toBeUndefined();
    expect(outputs.registerFeatures).toBeUndefined();
  });

  it("spatial before pagefind fails with a message about the missing hashes", async () => {
    await expect(runEmitters(noEntries(), [spatialEmitter], ctx()))
      .rejects.toThrow("the spatial emitter needs the pagefind emitter to run first: no catalogue hashes in ctx.shared");
  });
});

describe("emitter lists", () => {
  const options = { definitionsDir: "prebuild", allowMissingIds: false };

  it("a normal build runs search, map layers, then the definitions emitters", () => {
    expect(defaultEmitters(options).map((e) => e.name)).toEqual([
      "pagefind", "spatial", "graphs", "reference-data", "resource-indexes", "filter-labels", "page-plans", "cards",
    ]);
  });

  it("an Arches build has no map layers and ends with the business data", () => {
    expect(archesEmitters(options).map((e) => e.name)).toEqual([
      "pagefind", "graphs", "reference-data", "resource-indexes", "filter-labels", "page-plans", "cards", "arches-business-data",
    ]);
  });

  it("an emitter that needs the graphs fails with a message when they have not run", async () => {
    const withPreindex = { ...ctx(), shared: { preindex: { assetMetadata: [], registriesSet: new Set() } } };
    await expect(runEmitters(noEntries(), [cardsEmitter], withPreindex))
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

  it("writes no map layers or ids, and the manifest lists none", () => {
    expect(fs.existsSync(path.join(siteDir, "fgb"))).toBe(false);
    expect(fs.existsSync(path.join(siteDir, "ids.json"))).toBe(false);
    const manifest = JSON.parse(fs.readFileSync(path.join(siteDir, brand.manifestFile), "utf8"));
    expect(Object.keys(manifest.outputs).sort()).toEqual(["graphs", "recordIndex", "records", "reference", "text"]);
  });
});
