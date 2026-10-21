// @vitest-environment node
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { bundleOptions } from "./verify.mjs";

async function inputsOf(entry) {
  const result = await build({ ...bundleOptions(entry), write: false });
  return Object.keys(result.metafile.inputs);
}

describe("pages that must not load Alizarin", () => {
  it.each(["search", "map"])("%s bundle", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(`assets/${entry}.ts`);
    expect(inputs.filter((path) => path.includes("alizarin"))).toEqual([]);
  }, 60000);
});

describe("the relations engine package", () => {
  const inPackage = (path) => path.includes("packages/ros-madair");

  it.each(["search", "map"])("%s bundle does not include it", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(`assets/${entry}.ts`);
    expect(inputs.filter(inPackage)).toEqual([]);
  }, 60000);

  it("asset bundle includes it", async () => {
    const inputs = await inputsOf("asset");
    expect(inputs.filter(inPackage).length).toBeGreaterThan(0);
  }, 60000);
});
