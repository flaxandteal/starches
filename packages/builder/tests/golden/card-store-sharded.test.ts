import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { validateOutputs } from "@starches/contracts/node";

import { removeWorkDirs } from "./helpers";
import { buildWithCards, expectCardsMatchMeta, fragmentHashes, manifestCards, readJson } from "./card-store-helpers";

const SHARD_SIZE = 2;

describe("card store, sharded mode", () => {
  let siteDir: string;
  afterAll(removeWorkDirs);
  beforeAll(async () => {
    siteDir = await buildWithCards({ store: "sharded", shardSize: SHARD_SIZE });
  }, 300000);

  it("writes the right number of shards and an index mapping every hash to one", () => {
    const hashes = fragmentHashes(siteDir);
    expect(hashes.length).toBeGreaterThan(SHARD_SIZE);
    expect(manifestCards(siteDir)).toEqual({ store: "sharded", path: "cards/{shard}.json", index: "cards/index.json", shardSize: SHARD_SIZE });
    const index = readJson(siteDir, "cards/index.json");
    expect(Object.keys(index).sort()).toEqual(hashes);
    const shards = Math.ceil(hashes.length / SHARD_SIZE);
    expect(fs.readdirSync(path.join(siteDir, "cards")).sort()).toEqual(
      ["index.json", ...Array.from({ length: shards }, (_, n) => `${n}.json`)].sort(),
    );
    for (const [hash, shard] of Object.entries(index)) {
      expect(Object.keys(readJson(siteDir, `cards/${shard}.json`))).toContain(hash);
    }
  });

  it("holds the values Pagefind meta holds, without the geometry", () => {
    const cards: {[hash: string]: unknown} = {};
    for (const file of fs.readdirSync(path.join(siteDir, "cards")).filter((f) => f !== "index.json")) {
      Object.assign(cards, readJson(siteDir, `cards/${file}`));
    }
    expectCardsMatchMeta(siteDir, cards);
  });

  it("passes output validation, and fails it when a listed shard is missing", async () => {
    expect((await validateOutputs(siteDir)).errors).toEqual([]);
    fs.rmSync(path.join(siteDir, "cards/0.json"));
    const messages = (await validateOutputs(siteDir)).errors.map((e) => e.message);
    expect(messages).toContain("listed by the card index but missing on disk");
  });
});
