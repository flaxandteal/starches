import { beforeEach, describe, expect, it } from "@jest/globals";
import { validateManifest } from "@starches/contracts/node";

import { buildManifest } from "../../src/manifest";
import { REGISTRIES, addRegistries } from "../../src/utils";

const translatable = { toString: () => "Person" };
const text = { path: "pagefind" };
const ids = { type: "ids", path: "ids.json", formatVersion: 1 };
const spatial = { path: "flatbush.bin", ids: "flatbush.json" };
const features = { path: "fgb/global-assets.fgb" };
const registerFeatures = { path: "fgb/{registry}.fgb", index: "fgb/index.json" };
const everything = { text, ids, spatial, features, registerFeatures };
const models = { "g-1": { name: "Place" }, "g-2": { name: translatable } };

describe("buildManifest", () => {
  beforeEach(() => {
    REGISTRIES.length = 0;
    addRegistries(["state", "local"]);
  });

  it("buildManifest output passes validateManifest", () => {
    const manifest = buildManifest({ models, labels: { local: "Local" }, emitted: everything });
    expect(manifest.outputs.spatial).toBeDefined();
    expect(manifest.builder).toMatch(/^@[^/]+\/builder@\d/);
    expect(validateManifest(manifest)).toEqual({ errors: [], warnings: [] });
  });

  it("models carry template and slugPrefixes only when graphSettings sets them", () => {
    const manifest = buildManifest({
      models,
      labels: {},
      graphSettings: { "g-1": { template: "place", slugPrefixes: ["pl"] } },
      emitted: everything,
    });
    expect(manifest.models).toEqual({
      "g-1": { name: "Place", template: "place", slugPrefixes: ["pl"] },
      "g-2": { name: "Person" },
    });
  });

  it("lists exactly the entries the emitters returned, after text and before the fixed ones in layout order", () => {
    const { outputs } = buildManifest({ models, labels: {}, emitted: { text, registerFeatures } });
    expect(Object.keys(outputs)).toEqual(["text", "records", "recordIndex", "graphs", "reference", "registerFeatures"]);
  });

  it("includes ids.json only when an emitter returned it", () => {
    const withIds = buildManifest({ models, labels: {}, emitted: { text, ids } });
    expect(withIds.outputs.ids).toEqual(ids);
    expect(validateManifest(withIds)).toEqual({ errors: [], warnings: [] });
    expect(buildManifest({ models, labels: {}, emitted: { text } }).outputs.ids).toBeUndefined();
  });

  it("adds filterLabels when there are labels", () => {
    expect(buildManifest({ models, labels: {}, emitted: { text } }).outputs.filterLabels).toBeUndefined();
    expect(buildManifest({ models, labels: { local: "Local" }, emitted: { text } }).outputs.filterLabels).toBeDefined();
  });

  it("refuses to describe a build with no text index", () => {
    expect(() => buildManifest({ models, labels: {}, emitted: {} })).toThrow(/text/);
  });

  it("registers are sorted by slug with labels", () => {
    const { registers } = buildManifest({ models, labels: { state: "State" }, emitted: { text } });
    expect(registers).toEqual([{ slug: "local" }, { slug: "state", label: "State" }]);
  });
});
