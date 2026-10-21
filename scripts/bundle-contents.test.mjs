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
