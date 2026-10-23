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

describe("Node-only output validation", () => {
  it("no page bundle includes it or ajv", async () => {
    for (const entry of ["asset", "asset-list", "map", "search"]) {
      const inputs = await inputsOf(entry);
      expect(inputs).toContain(`assets/${entry}.ts`);
      expect(inputs.filter((path) => path.includes("validate-outputs.ts") || path.includes("node_modules/ajv/"))).toEqual([]);
    }
  }, 120000);
});

describe("the relations engine package", () => {
  const inPackage = (path) => path.includes("packages/ros-madair");

  it.each(["search", "map", "asset", "graph-detail"])("%s bundle does not include it", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(`assets/${entry}.ts`);
    expect(inputs.filter(inPackage)).toEqual([]);
  }, 60000);

  it("the relations bundle includes it", async () => {
    const inputs = await inputsOf("relations-entry");
    expect(inputs.filter(inPackage).length).toBeGreaterThan(0);
  }, 60000);
});

describe("the map libraries", () => {
  it("the search bundle includes none of them", async () => {
    const inputs = await inputsOf("search");
    expect(inputs).toContain("assets/search.ts");
    const mapLibraries = ["node_modules/flatbush", "node_modules/flatgeobuf", "node_modules/@turf"];
    expect(inputs.filter((path) => mapLibraries.some((library) => path.includes(library)))).toEqual([]);
  }, 60000);

  it("the map bundle includes the polygon filter", async () => {
    const inputs = await inputsOf("map");
    expect(inputs.filter((path) => path.includes("node_modules/@turf")).length).toBeGreaterThan(0);
  }, 60000);
});

describe("the Node-only indexers", () => {
  it("no page bundle includes them", async () => {
    for (const entry of ["asset", "asset-list", "map", "search"]) {
      const inputs = await inputsOf(entry);
      expect(inputs).toContain(`assets/${entry}.ts`);
      expect(inputs.filter((path) => path.includes("/indexer/"))).toEqual([]);
    }
  }, 120000);
});
