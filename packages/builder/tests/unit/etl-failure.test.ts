import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

let getAllFrom: () => AsyncGenerator<any>;
jest.unstable_mockModule("../../src/assets.ts", () => ({
  assetFunctions: { getAllFrom: (...args: any[]) => getAllFrom() },
}));

const { buildPreindex } = await import("../../src/etl.ts");

const stub = { initialize: async () => {} };
const run = () => buildPreindex(stub, "x.json", ["x.json"], undefined);

describe("buildPreindex failure handling", () => {
  const origCwd = process.cwd();
  beforeEach(() => {
    process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "etl-failure-")));
    getAllFrom = async function* () {
      throw new Error("boom");
    };
  });
  afterEach(() => process.chdir(origCwd));

  it("a failed run leaves no .pi or .pi.tmp file", async () => {
    await expect(run()).rejects.toThrow("boom");
    expect(fs.readdirSync("prebuild/preindex")).toEqual([]);
  });

  it("a failed run keeps the previous good .pi", async () => {
    fs.mkdirSync("prebuild/preindex", { recursive: true });
    fs.writeFileSync("prebuild/preindex/x.json.pi", '[{"a":1}]');
    await expect(run()).rejects.toThrow("boom");
    expect(fs.readdirSync("prebuild/preindex")).toEqual(["x.json.pi"]);
    expect(fs.readFileSync("prebuild/preindex/x.json.pi", "utf8")).toBe('[{"a":1}]');
  });

  it("a successful run writes a valid JSON array", async () => {
    getAllFrom = async function* () {};
    await run();
    expect(JSON.parse(fs.readFileSync("prebuild/preindex/x.json.pi", "utf8"))).toEqual([]);
    expect(fs.readdirSync("prebuild/preindex")).toEqual(["x.json.pi"]);
  });
});
