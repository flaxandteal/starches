import { describe, it, expect } from "@jest/globals";
import { dynamicFilterValues } from "../../src/metadata-extractor.ts";

const assetWith = (found: any) => ({ $: { getValuesAtPath: () => found } });
const phase = (label: string | null) =>
  Promise.resolve(label === null ? null : { ancestors: Promise.resolve([label]) });

describe("dynamicFilterValues", () => {
  it("walks suffix properties of promised view models and de-duplicates", async () => {
    const asset = assetWith([phase("Residential"), phase(null), phase("Retail"), phase("Residential")]);
    expect(await dynamicFilterValues(asset, "p", ["*", "ancestors", "0"])).toEqual(["Residential", "Retail"]);
  });

  it("expands a '*' over an array value", async () => {
    const asset = assetWith([Promise.resolve([{ n: "a" }, { n: "b" }])]);
    expect(await dynamicFilterValues(asset, "p", ["*", "n"])).toEqual(["a", "b"]);
  });

  it("gives an empty list when nothing is found", async () => {
    expect(await dynamicFilterValues(assetWith(undefined), "p", [])).toEqual([]);
  });
});
