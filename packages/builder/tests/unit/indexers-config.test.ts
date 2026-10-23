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

const tools = async (indexes?: Parameters<typeof plannedIndexers>[0]["indexes"], siteDir = ".") =>
  (await plannedIndexers({ definitionsDir: "prebuild", indexes, siteDir, forArches: false }))
    .filter(({ key }) => ["pagefind", "map", "custom"].includes(key));

describe("indexes in prebuild.json", () => {
  it("runs pagefind then the map when there is no indexes block", async () => {
    expect((await tools()).map(({ key, indexer }) => [key, indexer.name])).toEqual([["pagefind", "pagefind"], ["map", "spatial"]]);
  });

  it("still runs the map when indexes lists only pagefind, and leaves out an indexer set to false", async () => {
    expect((await tools({ pagefind: {} })).map(({ key }) => key)).toEqual(["pagefind", "map"]);
    expect((await tools({ map: false })).map(({ key }) => key)).toEqual(["pagefind"]);
  });

  it("hands an indexer its entry without use, and builds the map from its options", async () => {
    const [, map] = await tools({ map: { use: "map", join: "pagefind", slimFgb: true } });
    expect(map.config).toEqual({ join: "pagefind", slimFgb: true });
    expect(map.indexer.requires).toEqual(["pagefind"]);
  });

  it("fails before any indexer runs, naming every option the indexer's schema rejects", async () => {
    const seen: string[] = [];
    const recorder: Indexer = {
      name: "recorder", formatVersion: 1, configSchema: {}, requires: [],
      async build() { seen.push("recorder"); return {}; },
    };
    const planned = [
      { key: "recorder", indexer: recorder, config: {} },
      ...await tools({ map: { slim: true, category: 3 }, pagefind: { allowMissingIds: true } }),
    ];
    const run = runEmitters(noEntries(), planned, ctx());
    await expect(run).rejects.toThrow("prebuild.json: indexes.map.slim: unknown key");
    await expect(run).rejects.toThrow("prebuild.json: indexes.map.category: must be string");
    await expect(run).rejects.toThrow("prebuild.json: indexes.pagefind.allowMissingIds: unknown key");
    expect(seen).toEqual([]);
  });

  it("loads use as a module relative to the site and gives it its options", async () => {
    const siteDir = tempDir();
    fs.writeFileSync(path.join(siteDir, "my-indexer.mjs"), `export default {
      name: "custom", formatVersion: 1, requires: [],
      configSchema: { type: "object", additionalProperties: false, properties: { depth: { type: "integer" } } },
      async build(_entries, ctx) { ctx.shared.custom = ctx.config; return { client: { depth: ctx.config.depth } }; },
    };\n`);
    const [custom] = (await tools({ custom: { use: "./my-indexer.mjs", depth: 2 }, pagefind: false, map: false }, siteDir));
    expect(custom.indexer.name).toBe("custom");

    const run = ctx();
    await runEmitters(noEntries(), [custom], run);
    expect(run.shared.custom).toEqual({ depth: 2 });
    expect(JSON.parse(fs.readFileSync(path.join(run.outDir, "indexes.json"), "utf8")).custom.client).toEqual({ depth: 2 });
  });

  it("names the entry when use is neither built in nor a module", async () => {
    await expect(tools({ custom: { use: "nowhere" } }))
      .rejects.toThrow('prebuild.json: indexes.custom.use: "nowhere" is not a built-in indexer (pagefind, map)');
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
