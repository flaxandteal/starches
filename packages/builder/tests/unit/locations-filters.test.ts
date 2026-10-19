import { describe, it, expect } from "@jest/globals";
import { buildFeatureFilters } from "../../src/locations.ts";

const asset: any = {
  slug: "a",
  meta: { slug: "a", graphid: "g1", Category: '["Church"]', Era: '["Medieval"]' },
};

describe("buildFeatureFilters", () => {
  it("includes configured top-level filters alongside tags and designations", () => {
    const filters = buildFeatureFilters(asset, ["reg"], ["des"], { filters: [{ name: "Category" }] } as any);
    expect(filters).toEqual({ tags: ["reg"], designations: ["des"], Category: ["Church"] });
  });

  it("lets graph settings replace the top-level list", () => {
    const config: any = {
      filters: [{ name: "Category" }],
      graphSettings: { g1: { filters: [{ name: "Era" }] } },
    };
    expect(buildFeatureFilters(asset, [], [], config)).toEqual({
      tags: [], designations: [], Era: ["Medieval"],
    });
  });

  it("gives an empty list for a configured filter the asset lacks", () => {
    const filters = buildFeatureFilters(asset, [], [], { filters: [{ name: "Missing" }] } as any);
    expect(filters.Missing).toEqual([]);
  });
});
