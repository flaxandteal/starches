import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { brand } from "@starches/contracts";

import { cli_index } from "../../src/cli/index";
import { etl } from "../../src/etl";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";
import { flatbushIds, pagefindRecordsWithMeta } from "./normalise";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";
const BUSINESS_DATA = ["place-public", "place-private", "person"];

function words(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean))].sort();
}

/** The `$$$` route's records, as committed: content and filters per url. */
function committedPlaceRecords(placeUrls: Set<string>): Map<string, { content: string; filters: string }> {
  const snapFile = path.join(here, "__snapshots__/build-public.test.ts.snap");
  const exported: Record<string, string> = {};
  new Function("exports", fs.readFileSync(snapFile, "utf8"))(exported);
  const key = Object.keys(exported).find((name) => name.endsWith("writes the pagefind records 1"))!;
  const records = new Map<string, { content: string; filters: string }>();
  const record = /"content": "([\s\S]*?)",\n    "filters": \{([\s\S]*?)\n    \},[\s\S]*?"url": "(.*?)",\n/g;
  for (const [, content, filters, url] of exported[key].matchAll(record)) {
    if (placeUrls.has(url)) records.set(url, { content, filters: filters.replace(/\s/g, "").replace(/,([}\]])/g, "$1").replace(/,$/, "") });
  }
  return records;
}

// Card fields, a nodegroup card field, a filter that is also the map category, and registries from a concept.
const PLACE = {
  fields: {
    geometry: "geometry_feature",
    names: "name_value, all",
    excerpt: "description",
    street: "street, all",
    suburb: "suburb, all",
    status: "classification_label, all",
    address: "addresses, all",
    register: "register",
  },
  geometry: "geometry",
  text: { index: ["names"] },
  card: ["excerpt", "street", "suburb", "status", "address"],
  filters: ["register"],
  registries: "register",
};

describe("builder output with graph fields", () => {
  let records: any[];
  let workDir: string;

  afterAll(removeWorkDirs);

  beforeAll(async () => {
    workDir = trackedWorkDir();
    const configFile = path.join(workDir, "prebuild/prebuild.json");
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
    config.graphs.Place = PLACE;
    config.map = { index: { category: "register" } };
    fs.writeFileSync(configFile, JSON.stringify(config));
    // filter-labels reads every business data file once there are registries, and cannot parse the record with no id.
    fs.rmSync(path.join(workDir, "prebuild/business_data/place-missing-id.json"));
    await quietly(() => inDir(workDir, async () => {
      for (const name of BUSINESS_DATA) {
        await etl(`prebuild/business_data/${name}.json`, undefined, false);
      }
      await cli_index("prebuild", "prebuild/preindex", "docs", false, false);
    }));
    records = pagefindRecordsWithMeta(path.join(workDir, "docs")).filter((r) => r.meta.graphid === PLACE_ID);
  }, 300000);

  it("content has the same words as the $$$ route", () => {
    const committed = committedPlaceRecords(new Set(records.map((r) => r.url)));
    expect(records.length).toBeGreaterThan(0);
    expect(records.map((r) => r.url).sort()).toEqual([...committed.keys()].sort());
    for (const record of records) {
      expect(words(record.content)).toEqual(words(committed.get(record.url)!.content));
    }
  });

  it("filters add the register to the built-in ones", () => {
    const committed = committedPlaceRecords(new Set(records.map((r) => r.url)));
    for (const record of records) {
      const { register, ...builtIn } = record.filters;
      expect(register).toEqual(record.meta.register ? JSON.parse(record.meta.register) : []);
      const sorted = Object.fromEntries(Object.entries({ ...builtIn, tags: [] }).sort());
      expect(JSON.stringify(sorted).replace(/\s/g, "")).toBe(`{${committed.get(record.url)!.filters}}`);
    }
    expect(records.filter((r) => r.filters.register.length > 0).length).toBeGreaterThan(0);
  });

  it("registries are the slugs of the register field, and give the map points a regcode", () => {
    const registered = records.filter((r) => r.meta.registries !== "[]");
    expect(registered.length).toBeGreaterThan(0);
    for (const record of registered) {
      expect(record.filters.tags).toEqual(JSON.parse(record.meta.registries));
      expect(record.filters.tags).toEqual(record.filters.register.map((label: string) => label.toLowerCase().replace(/\s+/g, "-")));
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(workDir, "docs", brand.manifestFile), "utf8"));
    expect(manifest.registers.length).toBeGreaterThan(0);
    const { ids } = flatbushIds(path.join(workDir, "docs"));
    const urls = new Set(registered.map((r) => r.url));
    const mapped = ids.filter(([url]) => urls.has(url));
    expect(mapped.length).toBeGreaterThan(0);
    expect(mapped.every(([, regcode]) => regcode > 0)).toBe(true);
    expect(ids.filter(([url]) => !urls.has(url)).every(([, regcode]) => regcode === 0)).toBe(true);
  });

  it("the map category is the first value of the register filter", () => {
    const { ids } = flatbushIds(path.join(workDir, "docs"));
    const byUrl = new Map(records.map((r) => [r.url, r]));
    const placed = ids.filter(([url]) => byUrl.has(url));
    expect(placed.length).toBeGreaterThan(0);
    for (const [url, , category] of placed) expect(category).toBe(byUrl.get(url).filters.register[0] ?? null);
  });

  it("card keys land in meta, and excerpt in rawContent", () => {
    const card = records.map((r) => ({ url: r.url, rawContent: r.meta.rawContent, street: r.meta.street, suburb: r.meta.suburb }));
    expect(card.some((r) => r.street && r.suburb && r.rawContent)).toBe(true);
    expect(records.every((r) => !("excerpt" in r.meta))).toBe(true);
    expect(card).toMatchSnapshot();
  });

  it("a nodegroup card field is a JSON list with one object per address", () => {
    const addressed = records.filter((r) => r.meta.address);
    expect(addressed.length).toBeGreaterThan(0);
    for (const record of addressed) {
      const rows = JSON.parse(record.meta.address);
      expect(rows.map((row: { street: string }) => row.street).join(", ")).toBe(record.meta.street);
      expect(Object.keys(rows[0]).sort()).toEqual(["county", "postcode", "street", "suburb"]);
    }
    expect(addressed.some((r) => JSON.parse(r.meta.address).length > 1)).toBe(true);
  });

  it("the manifest lists the card schema, and records carry the card field", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(workDir, "docs", brand.manifestFile), "utf8"));
    expect(manifest.models[PLACE_ID].card).toMatchSnapshot();
    expect(manifest.models[PLACE_ID].card.map((field: { name: string }) => field.name)).toContain("status");
    expect(manifest.models[PLACE_ID].card).toContainEqual({ name: "address", type: "object", nullable: true });
    expect(records.some((r) => r.meta.status)).toBe(true);
  });
});
