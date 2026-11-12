import fs from "fs";
import type { ResourceModelWrapper } from "alizarin/inline";
import type { Indexer } from "@starches/contracts";

import { safeJoinPath } from "../safe-utils";
import { safeJsonParseFile, sharedResult } from "@starches/contracts/node";
import type { Asset } from "../types";
import type { GraphsResult } from "./graphs";
import { preindexResult } from "../preindex-loader";

/**
 * Generate resource index files (_{GRAPHID}.json) for each graph
 * These contain name and resourceinstanceid for each resource
 */
async function generateResourceIndexes(
    assetMetadata: Asset[],
    models: ResourceModelWrapper<any>[],
    outputDir: string,
    minify: boolean=false
): Promise<void> {
    await fs.promises.mkdir(`${outputDir}/definitions/business_data`, {"recursive": true});

    // Track resource summaries per graph for the index file
    const graphResourceSummaries: Map<string, Array<{resourceinstance: {name: string, resourceinstanceid: string, descriptors: {name: string, slug: string}, graph_id: string}}>> = new Map();
    const modelGraphIds = new Set(models.map(rmw => rmw.wkrm.graphId));

    await Promise.all(assetMetadata.map(async (asset) => {
        const businessDataDir = `${outputDir}/definitions/business_data`;
        const resourceFile = safeJoinPath(businessDataDir, `${asset.slug}.json`);
        if (!fs.existsSync(resourceFile)) {
            return;
        }

        // Get graphId from asset metadata, or fall back to reading from business data file
        let graphId = asset.meta.graphid;
        if (!graphId) {
            const resource = await safeJsonParseFile<any>(resourceFile);
            graphId = resource?.resourceinstance?.graph_id || "";
        }

        // Only include resources for models we're processing
        if (!modelGraphIds.has(graphId)) {
            return;
        }

        if (!graphResourceSummaries.has(graphId)) {
            graphResourceSummaries.set(graphId, []);
        }
        graphResourceSummaries.get(graphId)!.push({
            resourceinstance: {
                name: asset.meta.title || '',
                resourceinstanceid: asset.meta.resourceinstanceid,
                descriptors: {
                    name: asset.meta.title || '',
                    slug: asset.slug,
                },
                graph_id: graphId
            }
        });
    }));

    // Write index files for each graph (_{GRAPHID}.json)
    await Promise.all([...graphResourceSummaries].map(([graphId, summaries]) => {
        const indexData = {
            business_data: {
                resources: summaries
            }
        };
        return fs.promises.writeFile(
            `${outputDir}/definitions/business_data/_${graphId}.json`,
            JSON.stringify(indexData, null, minify ? undefined : 2)
        );
    }));

    console.log(`Generated ${graphResourceSummaries.size} resource index files`);
}

/** Writes `_{graphid}.json`, the name and id of each resource per model. */
export const resourceIndexesEmitter: Indexer = {
    name: "resource-indexes",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
        const { assetMetadata } = preindexResult(ctx, "the resource-indexes emitter");
        const { models } = sharedResult<GraphsResult>(ctx, "graphs", "the resource-indexes emitter");
        await generateResourceIndexes(assetMetadata, models, ctx.outDir, ctx.minify);
        return {};
    },
};
