import { describe, expect, it } from "@jest/globals";
import type { BuildContext, Emitter } from "@starches/contracts";

import { spatialEmitter } from "../../src/emitters";
import { buildManifest } from "../../src/manifest";
import { runEmitters } from "../../src/run-emitters";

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
