import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import type { IndexContext, Indexer } from "@starches/contracts";

import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const { plannedIndexers } = await import("../../src/emitters");
const { runEmitters } = await import("../../src/run-emitters");
const { cli_etl, cli_index } = await import("../../src/cli/index");

const tempDirs: string[] = [];
afterAll(() => {
  tempDirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
  removeWorkDirs();
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "indexers-config-"));
  tempDirs.push(dir);
  return dir;
}

const ctx = (): Omit<IndexContext, "config"> => ({
  outDir: tempDir(), workDir: ".", includePrivate: false, minify: false, warn: () => {}, shared: {},
  preindex: { assetMetadata: [], registriesSet: new Set() }, permittedModels: [], filterNames: [],
});

async function* noEntries() {}

const tools = async (config?: Parameters<typeof plannedIndexers>[0]["config"], siteDir = ".") =>
  (await plannedIndexers({ definitionsDir: "prebuild", config, siteDir, forArches: false }))
    .filter(({ key }) => ["search.index", "map.index", "indexes.custom"].includes(key));

describe("the indexers in the site config", () => {
  it("runs pagefind then the map when nothing is set, joining the map on pagefind", async () => {
    const planned = await tools();
    expect(planned.map(({ key, indexer }) => [key, indexer.name])).toEqual([["search.index", "pagefind"], ["map.index", "spatial"]]);
    expect(planned[1].config).toEqual({ join: "pagefind" });
    expect(planned[1].indexer.requires).toEqual(["pagefind"]);
  });

  it("leaves out a built-in indexer set to false, and keys the map on records without pagefind", async () => {
    expect((await tools({ map: { index: false } })).map(({ key }) => key)).toEqual(["search.index"]);
    const [map] = await tools({ search: { index: false } });
    expect(map.config).toEqual({ join: "record" });
    expect(map.indexer.requires).toEqual([]);
  });

  it("hands the map its options with the join filled in", async () => {
    const [, map] = await tools({ map: { index: { category: "Type", slimFgb: false } } });
    expect(map.config).toEqual({ category: "Type", slimFgb: false, join: "pagefind" });
  });

  it("refuses a record join while pagefind runs, saying the map could not find its cards", async () => {
    await expect(tools({ map: { index: { join: "record" } } }))
      .rejects.toThrow("map.index.join: record cannot be used while the Pagefind indexer runs: map cards are looked up by Pagefind hash, so no map point could find its card");
  });

  it("fails before any indexer runs, naming every option the indexer's schema rejects", async () => {
    const seen: string[] = [];
    const recorder: Indexer = {
      name: "recorder", formatVersion: 1, configSchema: {}, requires: [],
      async build() { seen.push("recorder"); return {}; },
    };
    const planned = [
      { key: "recorder", indexer: recorder, config: {} },
      ...await tools({ map: { index: { slim: true, category: 3 } as never }, search: { index: { allowMissingIds: true } } }),
    ];
    const run = runEmitters(noEntries(), planned, ctx());
    await expect(run).rejects.toThrow("prebuild.json: map.index.slim: unknown key");
    await expect(run).rejects.toThrow("prebuild.json: map.index.category: must be string");
    await expect(run).rejects.toThrow("prebuild.json: search.index.allowMissingIds: unknown key");
    expect(seen).toEqual([]);
  });

  it("loads use as a module relative to the site and gives it its options", async () => {
    const siteDir = tempDir();
    fs.writeFileSync(path.join(siteDir, "my-indexer.mjs"), `export default {
      name: "custom", formatVersion: 1, requires: [],
      configSchema: { type: "object", additionalProperties: false, properties: { depth: { type: "integer" } } },
      async build(_entries, ctx) { ctx.shared.custom = ctx.config; return { client: { depth: ctx.config.depth } }; },
    };\n`);
    const config = { indexes: { custom: { use: "./my-indexer.mjs", depth: 2 } }, search: { index: false as const }, map: { index: false as const } };
    const [custom] = await tools(config, siteDir);
    expect(custom.indexer.name).toBe("custom");

    const run = ctx();
    await runEmitters(noEntries(), [custom], run);
    expect(run.shared.custom).toEqual({ depth: 2 });
    expect(JSON.parse(fs.readFileSync(path.join(run.outDir, "indexes.json"), "utf8")).custom.client).toEqual({ depth: 2 });
  });

  it("names the entry when use is not a module", async () => {
    await expect(tools({ indexes: { custom: { use: "nowhere" } } }))
      .rejects.toThrow("prebuild.json: indexes.custom.use: ");
  });
});

describe("allowMissingIds", () => {
  let workDir: string;

  beforeAll(async () => {
    workDir = trackedWorkDir();
    const prebuildFile = path.join(workDir, "prebuild/prebuild.json");
    const { allowMissingIds, ...config } = JSON.parse(fs.readFileSync(prebuildFile, "utf8"));
    expect(allowMissingIds).toBe(true);
    fs.writeFileSync(prebuildFile, JSON.stringify(config));
    await quietly(() => inDir(workDir, () => cli_etl("prebuild/business_data/place-public.json", undefined, true)));
    // The ETL rejects a resource without an id, so one is removed from its output instead.
    const preindexDir = path.join(workDir, "prebuild/preindex");
    const piFile = path.join(preindexDir, fs.readdirSync(preindexDir).find((file) => file.endsWith(".pi"))!);
    const [first, ...rest] = JSON.parse(fs.readFileSync(piFile, "utf8"));
    delete first.meta.resourceinstanceid;
    fs.writeFileSync(piFile, JSON.stringify([first, ...rest]));
  }, 300000);

  const index = (siteDir: string, allowMissingIds: boolean) =>
    quietly(() => inDir(workDir, () => cli_index("prebuild", "prebuild/preindex", siteDir, true, false, false, allowMissingIds)));

  it("fails on a record without an id before any indexer writes, unless allowed", async () => {
    await expect(index("refused", false)).rejects.toThrow("records have no resourceinstanceid");
    expect(fs.existsSync(path.join(workDir, "refused/pagefind"))).toBe(false);
  }, 300000);

  it("indexes the record when the flag allows it", async () => {
    await index("flagged", true);
    expect(fs.existsSync(path.join(workDir, "flagged/pagefind"))).toBe(true);
  }, 300000);

  it("indexes the record when prebuild.json allows it", async () => {
    const prebuildFile = path.join(workDir, "prebuild/prebuild.json");
    fs.writeFileSync(prebuildFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(prebuildFile, "utf8")), allowMissingIds: true }));
    await index("configured", false);
    expect(fs.existsSync(path.join(workDir, "configured/pagefind"))).toBe(true);
  }, 300000);
});
