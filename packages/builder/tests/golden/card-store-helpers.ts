import { expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";

import { cli_etl, cli_index } from "../../src/cli/index";
import { inDir, quietly, trackedWorkDir } from "./helpers";
import { pagefindRecords } from "./normalise";

const BUSINESS_DATA = ["place-public", "place-private", "person"];

/** Builds the fixtures with `indexes.cards` set to `cards`, and returns the site directory. */
export async function buildWithCards(cards: object): Promise<string> {
  const workDir = trackedWorkDir();
  const configFile = path.join(workDir, "prebuild/prebuild.json");
  const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
  config.indexes.cards = cards;
  fs.writeFileSync(configFile, JSON.stringify(config));
  await quietly(() => inDir(workDir, async () => {
    for (const name of BUSINESS_DATA) {
      await cli_etl(`prebuild/business_data/${name}.json`, undefined, false);
    }
    await cli_index("prebuild", "prebuild/preindex", "docs", false, false);
  }));
  return path.join(workDir, "docs");
}

export function readJson(siteDir: string, file: string): any {
  return JSON.parse(fs.readFileSync(path.join(siteDir, file), "utf8"));
}

export function manifestCards(siteDir: string) {
  return readJson(siteDir, brand.manifestFile).outputs.cards;
}

/** The Pagefind hash of every indexed record. */
export function fragmentHashes(siteDir: string): string[] {
  return fs.readdirSync(path.join(siteDir, "pagefind/fragment")).map((f) => f.replace(".pf_fragment", "")).sort();
}

/** Each card must hold the title, slug and thumbnail its record's Pagefind meta holds, and no geometry. */
export function expectCardsMatchMeta(siteDir: string, cards: {[hash: string]: any}) {
  const records = pagefindRecords(siteDir);
  expect(records.length).toBeGreaterThan(0);
  const byUrl = new Map(Object.values(cards).map((card) => [card.url, card]));
  for (const { url, meta } of records) {
    const card = byUrl.get(url);
    expect(card).toBeDefined();
    expect(card.title).toBe(meta.title);
    expect(card.slug).toBe(meta.slug);
    expect(card.geometry).toBeUndefined();
    if (meta.location) expect(card.location).toBe(meta.location);
    if (meta.rawContent) expect(card.rawContent).toBe(meta.rawContent);
  }
  expect(Object.values(cards).some((card) => card.location)).toBe(true);
  expect(Object.values(cards).some((card) => card.rawContent)).toBe(true);
}
