import { describe, it, expect, jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

const reindexFgb = jest.fn(async (input: string, output: string) => {
  expect(fs.existsSync(input)).toBe(true);
  fs.copyFileSync(input, output);
});
jest.unstable_mockModule("../../src/native-reindex.ts", () => ({ reindexFgb }));

const { buildFlatbush } = await import("../../src/flatbush.ts");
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
});
