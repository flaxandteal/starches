import { describe, it, expect, beforeEach } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

import { runRecords } from "../../src/run-records.ts";
import type { RecordContext, RecordStage } from "../../src/types";

const outputs = { preindexDir: "pre/preindex", fgbDir: "pre/fgb" };

function sourceOf(count: number, released: string[]) {
  return {
    name: "x.json",
    async *graphs() {},
    async *records() {
      for (let i = 0; i < count; i++) {
        const id = `r${i}`;
        yield { graphId: "g", resource: { id }, asset: { id, $: { release: () => released.push(id) } } };
      }
    },
  };
}

// Writes a minimal Asset per record, or drops those whose id is in `dropIds`.
function stageFor(dropIds: string[], batchSizes: number[]): RecordStage {
  let inFlight = 0;
  return async (state) => {
    inFlight++;
    await new Promise((resolve) => setImmediate(resolve));
    batchSizes.push(inFlight);
    inFlight--;
    if (dropIds.includes(state.asset.id)) return null;
    return { ...state, meta: { slug: state.asset.id, meta: { registries: "[]" } } as any };
  };
}

describe("runRecords", () => {
  let workDir: string;
  let ctx: RecordContext;
  beforeEach(() => {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), "run-records-"));
    ctx = { outDir: workDir, workDir, includePrivate: false, minify: false, resourcePrefix: undefined, siteDir: workDir, warn: () => {}, shared: {} };
  });

  const written = () => JSON.parse(fs.readFileSync(path.join(workDir, "pre/preindex/x.json.pi"), "utf8"));

  it("processes 11 records as a batch of 10 and a batch of 1", async () => {
    const released: string[] = [];
    const concurrent: number[] = [];
    await runRecords(sourceOf(11, released), [stageFor([], concurrent)], ctx, outputs);
    expect(Math.max(...concurrent)).toBe(10);
    expect(concurrent.length).toBe(11);
    expect(written().map((a: any) => a.slug)).toEqual(Array.from({ length: 11 }, (_, i) => `r${i}`));
  });

  it("drops a record whose stage returns null, and still releases it", async () => {
    const released: string[] = [];
    await runRecords(sourceOf(3, released), [stageFor(["r1"], [])], ctx, outputs);
    expect(written().map((a: any) => a.slug)).toEqual(["r0", "r2"]);
    expect(released).toEqual(["r0", "r1", "r2"]);
  });

  it("aborts the preindex when a stage throws", async () => {
    const failing: RecordStage = async () => {
      throw new Error("boom");
    };
    await expect(runRecords(sourceOf(2, []), [failing], ctx, outputs)).rejects.toThrow("boom");
    expect(fs.readdirSync(path.join(workDir, "pre/preindex"))).toEqual([]);
  });
});
