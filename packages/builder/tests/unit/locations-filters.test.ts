import { describe, it, expect } from "@jest/globals";
import { buildFeatureFilters, featureProperties } from "@starches/map/indexer/locations";
import { filterNames } from "../../src/search-definition";

const asset: any = {
  slug: "a",
  meta: { slug: "a", graphid: "g1", Category: '["Church"]', Era: '["Medieval"]' },
};

describe("buildFeatureFilters", () => {
  const config: any = { graphs: { "*": {}, Place: { filters: ["Category"] }, Ship: { filters: ["Era", "Category"] } } };

  it("lists every graph's filters, in order of first mention, alongside tags and designations", () => {
    const filters = buildFeatureFilters(asset, ["reg"], ["des"], filterNames(config));
    expect(filters).toEqual({ tags: ["reg"], designations: ["des"], Category: ["Church"], Era: ["Medieval"] });
    expect(Object.keys(filters)).toEqual(["tags", "designations", "Category", "Era"]);
  });

  it("gives an empty list for a filter the asset lacks", () => {
    const filters = buildFeatureFilters(asset, [], [], ["Missing"]);
    expect(filters.Missing).toEqual([]);
  });
});

describe("featureProperties", () => {
  const full: any = { slug: "a", content: "text", meta: { slug: "a", title: "A", Category: '["Church"]' } };
  const call = (slimFgb?: boolean) => featureProperties(full, "en_abc", ["reg"], ["des"], 7, "Church", { filterNames: [], slimFgb });

  it("slimFgb writes only hash, regcode, filters and category", () => {
    expect(call(true)).toEqual({
      hash: "en_abc",
      regcode: 7,
      filters: { tags: ["reg"], designations: ["des"] },
      category: "Church",
    });
  });

  it("without a Pagefind join the card is always full and carries the record id", () => {
    const properties = featureProperties(full, "rec-1", ["reg"], ["des"], 7, "Church", { filterNames: [], slimFgb: true }, false);
    expect(properties).toMatchObject({ id: "rec-1", content: "text", regcode: 7 });
    expect(properties).not.toHaveProperty("hash");
  });

  it("without slimFgb the properties are unchanged", () => {
    expect(call()).toEqual({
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
