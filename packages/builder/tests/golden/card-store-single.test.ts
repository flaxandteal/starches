import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { validateOutputs } from "@starches/contracts/node";

import { cardsEmitter } from "../../src/emitters/cards";
import { runEmitters } from "../../src/run-emitters";
import { removeWorkDirs } from "./helpers";
import { buildWithCards, expectCardsMatchMeta, fragmentHashes, manifestCards, readJson } from "./card-store-helpers";

async function* noEntries() {}

describe("card store, single mode", () => {
  let siteDir: string;
  afterAll(removeWorkDirs);
  beforeAll(async () => {
    siteDir = await buildWithCards({});
  }, 300000);

  it("writes one file holding a card for every Pagefind hash", () => {
    expect(manifestCards(siteDir)).toEqual({ store: "single", path: "cards/cards.json" });
    const cards = readJson(siteDir, "cards/cards.json");
    expect(fragmentHashes(siteDir).length).toBeGreaterThan(0);
    expect(Object.keys(cards).sort()).toEqual(fragmentHashes(siteDir));
    expect(fs.readdirSync(path.join(siteDir, "cards"))).toEqual(["cards.json"]);
  });

  it("holds its record's title and slug, without the geometry", () => {
    expectCardsMatchMeta(siteDir, readJson(siteDir, "cards/cards.json"));
  });

  it("passes output validation, and fails it when a hash has no card", async () => {
    expect((await validateOutputs(siteDir)).errors).toEqual([]);
    const cards = readJson(siteDir, "cards/cards.json");
    const [missing] = Object.keys(cards);
    delete cards[missing];
    fs.writeFileSync(path.join(siteDir, "cards/cards.json"), JSON.stringify(cards));
    expect((await validateOutputs(siteDir)).errors.map((e) => e.message)).toEqual([`Pagefind hash ${missing} has no card`]);
  });

  it("rejects an unknown store mode before anything runs", async () => {
    const planned = [{ key: "indexes.cards", indexer: cardsEmitter, config: { store: "zipped" } }];
    const ctx = { outDir: ".", workDir: ".", includePrivate: false, minify: false, warn: () => {}, shared: {}, preindex: { assetMetadata: [], registriesSet: new Set<string>() }, permittedModels: [], filterNames: [] };
    await expect(runEmitters(noEntries(), planned, ctx)).rejects.toThrow("indexes.cards.store");
  });
});
