import { beforeEach, describe, expect, it } from "@jest/globals";
import { validateManifest } from "@starches/contracts/node";

import { buildManifest } from "../../src/manifest";
import { REGISTRIES, addRegistries } from "../../src/utils";

const translatable = { toString: () => "Person" };
const models = { "g-1": { name: "Place" }, "g-2": { name: translatable } };

describe("buildManifest", () => {
  beforeEach(() => {
    REGISTRIES.length = 0;
    addRegistries(["state", "local"]);
  });

  it("buildManifest output passes validateManifest", () => {
    const manifest = buildManifest({ models, labels: { local: "Local" }, forArches: false });
    expect(manifest.outputs.spatial).toBeDefined();
    expect(manifest.builder).toMatch(/^@[^/]+\/builder@\d/);
    expect(validateManifest(manifest)).toEqual({ errors: [], warnings: [] });
  });

  it("models carry template and slugPrefixes only when graphSettings sets them", () => {
    const manifest = buildManifest({
      models,
      labels: {},
      graphSettings: { "g-1": { template: "place", slugPrefixes: ["pl"] } },
      forArches: false,
    });
    expect(manifest.models).toEqual({
      "g-1": { name: "Place", template: "place", slugPrefixes: ["pl"] },
      "g-2": { name: "Person" },
    });
  });

  it("leaves out outputs that were not written", () => {
    const { outputs } = buildManifest({ models, labels: {}, forArches: false, hasLocations: false });
    expect(outputs.spatial).toBeUndefined();
    expect(outputs.features).toBeUndefined();
    expect(outputs.filterLabels).toBeUndefined();
    expect(outputs.registerFeatures).toBeDefined();
  });

  it("normal-mode manifest lists ids.json; FOR_ARCHES does not", () => {
    const normal = buildManifest({ models, labels: {}, forArches: false });
    expect(normal.outputs.ids).toEqual({ type: "ids", path: "ids.json", formatVersion: 1 });
    expect(validateManifest(normal)).toEqual({ errors: [], warnings: [] });
    expect(buildManifest({ models, labels: {}, forArches: true }).outputs.ids).toBeUndefined();
  });

  it("FOR_ARCHES manifest has no spatial outputs", () => {
    const { outputs } = buildManifest({ models, labels: {}, forArches: true });
    expect(Object.keys(outputs).sort()).toEqual(
      ["graphs", "records", "recordIndex", "reference", "text"].sort()
    );
  });

  it("registers are sorted by slug with labels", () => {
    const { registers } = buildManifest({ models, labels: { state: "State" }, forArches: false });
    expect(registers).toEqual([{ slug: "local" }, { slug: "state", label: "State" }]);
  });
});
