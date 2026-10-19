import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { brand } from "@starches/contracts";

import { cli_etl, cli_index } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";
import { pagefindRecords } from "./normalise";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";
const BUSINESS_DATA = ["place-public", "place-private", "person"];

function words(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean))].sort();
}

/** The `$$$` route's records, as committed: content and filters per url. */
function committedPlaceRecords(): Map<string, { content: string; filters: string }> {
  const snapFile = path.join(here, "__snapshots__/build-public.test.ts.snap");
  const exported: Record<string, string> = {};
  new Function("exports", fs.readFileSync(snapFile, "utf8"))(exported);
  const key = Object.keys(exported).find((name) => name.endsWith("writes the pagefind records 1"))!;
  const records = new Map<string, { content: string; filters: string }>();
  const record = /"content": "([\s\S]*?)",\n    "filters": \{([\s\S]*?)\n    \},[\s\S]*?"graphid": "(.*?)",[\s\S]*?"url": "(.*?)",\n/g;
  for (const [, content, filters, graphid, url] of exported[key].matchAll(record)) {
    if (graphid === PLACE_ID) records.set(url, { content, filters: filters.replace(/\s/g, "").replace(/,([}\]])/g, "$1").replace(/,$/, "") });
  }
  return records;
}

describe("builder output with a search definition", () => {
  let records: any[];
  let workDir: string;

  afterAll(removeWorkDirs);

  beforeAll(async () => {
    workDir = trackedWorkDir();
    const searchDir = path.join(workDir, brand.projectFolder, "search");
    fs.mkdirSync(searchDir, { recursive: true });
    fs.copyFileSync(path.join(here, "search-definition/place.yaml"), path.join(searchDir, "place.yaml"));
    await quietly(() => inDir(workDir, async () => {
      for (const name of BUSINESS_DATA) {
        await cli_etl(`prebuild/business_data/${name}.json`, undefined, false);
      }
      await cli_index("prebuild", "prebuild/preindex", "docs", false, false);
    }));
    records = pagefindRecords(path.join(workDir, "docs")).filter((r) => r.meta.graphid === PLACE_ID);
  }, 300000);

  it("content has the same words as the $$$ route", () => {
    const committed = committedPlaceRecords();
    expect(records.length).toBeGreaterThan(0);
    expect(records.map((r) => r.url).sort()).toEqual([...committed.keys()].sort());
    for (const record of records) {
      expect(words(record.content)).toEqual(words(committed.get(record.url)!.content));
    }
  });

  it("filters are unchanged", () => {
    const committed = committedPlaceRecords();
    for (const record of records) {
      const sorted = Object.fromEntries(Object.entries(record.filters).sort());
      expect(JSON.stringify(sorted).replace(/\s/g, "")).toBe(`{${committed.get(record.url)!.filters}}`);
    }
  });

  it("card keys land in meta, and excerpt in rawContent", () => {
    const card = records.map((r) => ({ url: r.url, rawContent: r.meta.rawContent, street: r.meta.street, suburb: r.meta.suburb }));
    expect(card.some((r) => r.street && r.suburb && r.rawContent)).toBe(true);
    expect(records.every((r) => !("excerpt" in r.meta))).toBe(true);
    expect(card).toMatchSnapshot();
  });

  it("the manifest lists the card schema, and records carry the card field", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(workDir, "docs", brand.manifestFile), "utf8"));
    expect(manifest.models[PLACE_ID].card).toMatchSnapshot();
    expect(manifest.models[PLACE_ID].card.map((field: { name: string }) => field.name)).toContain("status");
    expect(records.some((r) => r.meta.status)).toBe(true);
  });
});
