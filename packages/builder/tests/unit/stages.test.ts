import { describe, it, expect, beforeEach, afterEach, jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import { staticStore } from "alizarin/inline";
import { assetFunctions } from "../../src/assets.ts";
import { recordStages, runStages } from "../../src/stages/index.ts";
import { DESCRIPTOR_FAILED } from "../../src/stages/descriptors.ts";
import { VERSION_SUFFIX_STRIPPED } from "../../src/stages/version-suffix.ts";
import type { RecordContext, RecordStage } from "../../src/types.ts";

const fileConfig = { node: ".images.image_file", prefix: "https://cdn.test", variants: { thumbnail: "m240" } };
const REGISTRY_PATH = "record_and_registry_membership.record_or_registry";

function fakeAsset(opts: { softDeleted?: boolean, modelClassName?: string, failDescriptors?: boolean } = {}) {
  const exported = [{ tileid: "t1", data: { nref: [{ resourceId: "r2" }] } }];
  const setTileDataForNode = jest.fn(() => true);
  const wasmWrapper = {
    setTileDataForNode,
    exportTilesJson: () => JSON.stringify(exported),
    getDescriptors: () => {
      if (opts.failDescriptors) throw new Error("boom");
      return { name: "Fort 3.0", description: "d", slug: "fort", map_popup: "p" };
    },
    getValuesAtPath: (node: string) => node === fileConfig.node
      ? { totalValues: 1, getValue: () => ({ tileId: "t1", nodeId: "nfile", tileData: [new Map([["name", "a b.jpg"], ["url", "old"]])] }) }
      : { totalValues: 0 },
  };
  const asset = {
    id: "a1",
    __: { wkrm: { modelClassName: opts.modelClassName ?? "HeritageAsset", graphId: "g1" }, },
    __has: async () => true,
    soft_deleted: Promise.resolve(opts.softDeleted ?? false),
    forJson: async () => ({ root: {} }),
    forDisplayJson: async () => ({ root: {} }),
    $: {
      wasmWrapper,
      getValuesAtPath: (valuePath: string) => valuePath === REGISTRY_PATH
        ? [Promise.resolve({ getSlug: async () => "reg-a" }), Promise.resolve([{ getSlug: async () => "reg-a" }])]
        : [],
      resource: { tiles: [{ tileid: "t1", data: {} }], resourceinstance: { name: "Old 1.2", descriptors: null } } },
  };
  return { asset, setTileDataForNode };
}

describe("record stages", () => {
  let siteDir: string;
  let warnings: string[];
  let ctx: RecordContext;

  beforeEach(() => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "stages-"));
    warnings = [];
    ctx = { outDir: siteDir, workDir: siteDir, siteDir, includePrivate: false, minify: false, resourcePrefix: undefined, warn: (m) => warnings.push(m), shared: {} };
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(assetFunctions, "graphConfig").mockReturnValue({ files: [fileConfig], registries: { field: { path: REGISTRY_PATH } } } as any);
    jest.spyOn(assetFunctions, "getMeta").mockImplementation(async () => ({ slug: "fort", meta: { title: "Fort 3.0", thumbnailUrl: "http://old/pic.jpg", scopes: "[]" } }) as any);
    jest.spyOn(staticStore.registry, "getFull").mockReturnValue({ resourceinstance: { graph_id: "g2", name: "Related", descriptors: { name: "Related" } } } as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(siteDir, { recursive: true, force: true });
  });

  async function run(stages: RecordStage[], opts: Parameters<typeof fakeAsset>[0] = {}) {
    fs.rmSync(path.join(siteDir, "definitions"), { recursive: true, force: true });
    const { asset, setTileDataForNode } = fakeAsset(opts);
    const state = { graphId: "g1", resource: asset.$.resource, asset, span: { setAttribute: () => {} } };
    const result = await runStages(stages, state, ctx);
    const file = path.join(siteDir, "definitions/business_data/fort.json");
    return { result, setTileDataForNode, written: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null };
  }

  it("writes the record with every stage's contribution", async () => {
    const { result, written, setTileDataForNode } = await run(recordStages);
    expect(result?.meta?.slug).toBe("fort");
    expect(setTileDataForNode).toHaveBeenCalledWith("t1", "nfile", [expect.objectContaining({ url: "https://cdn.test/a%20b.jpg", thumbnailUrl: "https://cdn.test/m240/a%20b.jpg" })]);
    expect(written.tiles).toEqual([{ tileid: "t1", data: { nref: [{ resourceId: "r2" }] } }]);
    expect(written.__cache.t1.nref).toMatchObject({ datatype: "resource-instance", id: "r2", type: "g2", title: "Related" });
    expect(written.resourceinstance.name).toBe("Fort");
    expect(written.resourceinstance.descriptors.name).toBe("Fort");
    expect(written.metadata).toMatchObject({ title: "Fort 3.0", thumbnailUrl: "https://cdn.test/m240/pic.jpg", registries: '["reg-a"]' });
    expect(Object.keys(written).slice(-3)).toEqual(["__cache", "__scopes", "metadata"]);
    expect(warnings).toEqual([VERSION_SUFFIX_STRIPPED]);
  });

  it("drops a soft-deleted HeritageAsset and writes nothing", async () => {
    const { result, written } = await run(recordStages, { softDeleted: true });
    expect(result).toBeNull();
    expect(written).toBeNull();
  });

  it("warns once for models without soft deletion, and keeps the record", async () => {
    await run(recordStages, { modelClassName: "Person" });
    await run(recordStages, { modelClassName: "Person" });
    expect((console.warn as jest.Mock).mock.calls.filter((c) => c[0] === "No soft deletion, assuming all present")).toHaveLength(1);
  });

  it("counts a failed descriptor recomputation", async () => {
    await run(recordStages, { failDescriptors: true });
    expect(warnings).toContain(DESCRIPTOR_FAILED);
  });

  it("every stage in the list changes the outcome when removed", async () => {
    const fingerprint = async (stages: RecordStage[]) => {
      try {
        const live = await run(stages);
        const deleted = await run(stages, { softDeleted: true });
        return JSON.stringify([live.written, live.setTileDataForNode.mock.calls, live.result?.meta, deleted.written]);
      } catch (e) {
        return `error: ${e}`;
      } finally {
        ctx.shared = {};
      }
    };
    const full = await fingerprint(recordStages);
    expect(full).toContain("Fort");
    for (const stage of recordStages) {
      expect([stage.name, await fingerprint(recordStages.filter((s) => s !== stage)) === full]).toEqual([stage.name, false]);
    }
  });
});
