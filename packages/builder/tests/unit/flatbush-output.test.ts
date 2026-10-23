import { describe, it, expect, jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

const reindexFgb = jest.fn(async (input: string, output: string) => {
  expect(fs.existsSync(input)).toBe(true);
  fs.copyFileSync(input, output);
});
jest.unstable_mockModule("../../src/native-reindex.ts", () => ({ reindexFgb }));

const { buildFlatbush } = await import("@starches/map/indexer/flatbush");
const { IndexEntry } = await import("../../src/types.ts");

describe("buildFlatbush", () => {
  it("writes global-assets.fgb and leaves no unindexed fgb in the output dir", async () => {
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "flatbush-out-"));
    fs.mkdirSync(`${outputDir}/fgb`);
    const feature = {
      type: "Feature" as const,
      properties: { a: "b" },
      geometry: { type: "Point" as const, coordinates: [1, 2] },
    };
    await buildFlatbush([[new IndexEntry([1, 2], "hash1", 1, "id1", "slug1"), feature]], outputDir);

    expect(reindexFgb).toHaveBeenCalledTimes(1);
    const unindexedPath = reindexFgb.mock.calls[0][0];
    expect(fs.existsSync(unindexedPath)).toBe(false);
    expect(fs.readdirSync(`${outputDir}/fgb`)).toEqual(["global-assets.fgb"]);
    expect(fs.statSync(`${outputDir}/fgb/global-assets.fgb`).size).toBeGreaterThan(0);
  });

  it("writes the category as the third flatbush.json column", async () => {
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "flatbush-out-"));
    fs.mkdirSync(`${outputDir}/fgb`);
    const feature = (coordinates: number[]) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "Point" as const, coordinates },
    });
    await buildFlatbush([
      [new IndexEntry([1, 2], "hash1", 1, "id1", "slug1", "Church"), feature([1, 2])],
      [new IndexEntry([3, 4], "hash2", 2, "id2", "slug2"), feature([3, 4])],
    ], outputDir);

    const rows = JSON.parse(fs.readFileSync(`${outputDir}/flatbush.json`, "utf8"));
    expect(rows).toEqual([["hash1", 1, "Church"], ["hash2", 2, null]]);
  });
});
