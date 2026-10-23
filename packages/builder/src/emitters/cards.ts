import type { Indexer } from "@starches/contracts";

import { assetFunctions } from "../assets";
import { CARD_BUDGET_BYTES, cardSchema, meanCardBytes, type CardField } from "../search-definition";
import { sharedResult, type GraphsResult } from "./graphs";
import { preindexResult } from "../preindex-loader";

/** Works out the card schema per model, warns when its cards are heavy, and leaves the schemas in `ctx.shared.cards`. */
export const cardsEmitter: Indexer = {
    name: "cards",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
        const { assetMetadata } = preindexResult(ctx, "the cards emitter");
        const { allMeta, modelGraphs } = sharedResult<GraphsResult>(ctx, "graphs", "the cards emitter");
        const cards: {[graphId: string]: CardField[]} = {};
        for (const [graphId, modelMeta] of Object.entries(allMeta.models)) {
            const { card } = assetFunctions.graphConfig(graphId);
            const graph = modelGraphs.map((g) => g.graph[0]).find((candidate) => candidate.graphid === graphId);
            if (!card || !graph) continue;
            cards[graphId] = cardSchema(card, graph);
            const records = assetMetadata.filter((asset) => asset.meta.graphid === graphId).map((asset) => asset.meta);
            const mean = meanCardBytes(cards[graphId], records);
            if (mean > CARD_BUDGET_BYTES) {
                ctx.warn(`${(modelMeta as {name?: unknown}).name}: card values average ${Math.round(mean)} bytes per record, over the ${CARD_BUDGET_BYTES} byte budget`);
            }
        }
        ctx.shared.cards = cards;
        return {};
    },
};
