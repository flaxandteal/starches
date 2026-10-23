import { describe, it, expect } from "@jest/globals";
import { buildFeatureFilters, featureProperties } from "@starches/map/indexer/locations";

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

describe("featureProperties", () => {
  const full: any = { slug: "a", content: "text", meta: { slug: "a", title: "A", Category: '["Church"]' } };
  const call = (config?: any) => featureProperties(full, "en_abc", ["reg"], ["des"], 7, "Church", config);

  it("slimFgb writes only hash, regcode, filters and category", () => {
    expect(call({ slimFgb: true })).toEqual({
      hash: "en_abc",
      regcode: 7,
      filters: { tags: ["reg"], designations: ["des"] },
      category: "Church",
    });
  });

  it("without a Pagefind join the card is always full and carries the record id", () => {
    const properties = featureProperties(full, "rec-1", ["reg"], ["des"], 7, "Church", { slimFgb: true } as any, false);
    expect(properties).toMatchObject({ id: "rec-1", content: "text", regcode: 7 });
    expect(properties).not.toHaveProperty("hash");
  });

  it("without slimFgb the properties are unchanged", () => {
    expect(call({})).toEqual({
      url: "/asset/?slug=a",
      content: "text",
      language: "en",
      regcode: 7,
      filters: { tags: ["reg"], designations: ["des"] },
      meta: full.meta,
      category: "Church",
    });
  });
});
