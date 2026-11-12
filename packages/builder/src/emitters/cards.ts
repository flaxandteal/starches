import fs from "fs";
import path from "path";
import type { BuildManifest, Indexer } from "@starches/contracts";
import { pagefindResult } from "@starches/pagefind/indexer";

import { assetFunctions } from "../assets";
import { CARD_BUDGET_BYTES, cardSchema, meanCardBytes, type CardField } from "../search-definition";
import type { GraphsResult } from "./graphs";
import { sharedResult } from "@starches/contracts/node";
import type { Asset } from "../types";
import { preindexResult } from "../preindex-loader";

const DEFAULT_SHARD_SIZE = 200;

type CardRecord = {[field: string]: string};

/** A record's card: the values its Pagefind meta holds, minus the geometry. */
function cardRecord(asset: Asset, fields: CardField[]): CardRecord {
    const { meta } = asset;
    const card: CardRecord = { title: meta.title, url: `/asset/?slug=${meta.slug}`, slug: meta.slug };
    const names = ["location", "thumbnailUrl", "thumbnailAltText", ...fields.map(({ name }) => name === "excerpt" ? "rawContent" : name)];
    for (const name of names) {
        if (meta[name]) card[name] = meta[name];
    }
    return card;
}

/** Writes the cards under `cards/`, as one file or shards plus an index from hash to shard; returns the manifest entry. */
async function writeCardStore(outDir: string, cards: {[hash: string]: CardRecord}, store: string, shardSize: number): Promise<NonNullable<BuildManifest["outputs"]["cards"]>> {
    const dir = path.join(outDir, "cards");
    await fs.promises.mkdir(dir, { recursive: true });
    if (store === "single") {
        await fs.promises.writeFile(path.join(dir, "cards.json"), JSON.stringify(cards));
        return { store, path: "cards/cards.json" };
    }
    const hashes = Object.keys(cards);
    const shardOf: {[hash: string]: number} = {};
    for (let first = 0; first < hashes.length; first += shardSize) {
        const shard = first / shardSize;
        const members = hashes.slice(first, first + shardSize);
        members.forEach((hash) => { shardOf[hash] = shard; });
        await fs.promises.writeFile(path.join(dir, `${shard}.json`), JSON.stringify(Object.fromEntries(members.map((hash) => [hash, cards[hash]]))));
    }
    await fs.promises.writeFile(path.join(dir, "index.json"), JSON.stringify(shardOf));
    return { store, path: "cards/{shard}.json", index: "cards/index.json", shardSize };
}

/** Works out the card schema per model, warns when its cards are heavy, leaves the schemas in `ctx.shared.cards`, and writes the card store keyed by Pagefind hash. */
export const cardsEmitter: Indexer = {
    name: "cards",
    formatVersion: 1,
    configSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
            store: { enum: ["single", "sharded"] },
            shardSize: { type: "integer", minimum: 1 },
        },
    },
    requires: ["pagefind"],
    async build(_entries, ctx) {
        const { store = "single", shardSize = DEFAULT_SHARD_SIZE } = ctx.config as { store?: string, shardSize?: number };
        const { assetMetadata } = preindexResult(ctx, "the cards emitter");
        const { allMeta, modelGraphs } = sharedResult<GraphsResult>(ctx, "graphs", "the cards emitter");
        const cards: {[graphId: string]: CardField[]} = {};
        for (const [graphId, modelMeta] of Object.entries(allMeta.models)) {
            const { card, markdownCard } = assetFunctions.graphConfig(graphId);
            const graph = modelGraphs.map((g) => g.graph[0]).find((candidate) => candidate.graphid === graphId);
            if (!card || !graph) continue;
            cards[graphId] = cardSchema(card, graph, markdownCard);
            const records = assetMetadata.filter((asset) => asset.meta.graphid === graphId).map((asset) => asset.meta);
            const mean = meanCardBytes(cards[graphId], records);
            if (mean > CARD_BUDGET_BYTES) {
                ctx.warn(`${(modelMeta as {name?: unknown}).name}: card values average ${Math.round(mean)} bytes per record, over the ${CARD_BUDGET_BYTES} byte budget`);
            }
        }
        ctx.shared.cards = cards;

        const { hashes } = pagefindResult(ctx, "the cards emitter");
        const byHash: {[hash: string]: CardRecord} = {};
        for (const asset of assetMetadata) {
            const hash = hashes[asset.slug];
            if (hash) byHash[hash] = cardRecord(asset, cards[asset.meta.graphid] ?? []);
        }
        const entry = await writeCardStore(ctx.outDir, byHash, store, shardSize);
        return { outputs: { cards: entry }, files: { cards: entry.index ?? entry.path } };
    },
};
