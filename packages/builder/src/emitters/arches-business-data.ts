import fs from "fs";
import type { ResourceModelWrapper } from "alizarin/inline";
import type { Indexer } from "@starches/contracts";

import { CHUNK_SIZE_CHARS } from "../config";
import { safeJoinPath } from "../safe-utils";
import { safeJsonParseFile, sharedResult } from "@starches/contracts/node";
import type { Asset } from "../types";
import type { GraphsResult } from "./graphs";
import { preindexResult } from "../preindex-loader";

/**
 * Generate Arches business data files (chunked by model)
 */
async function generateArchesBusinessData(
    assetMetadata: Asset[],
    models: ResourceModelWrapper<any>[],
    outputDir: string
): Promise<void> {
    await fs.promises.mkdir(`${outputDir}/definitions/business_data`, {"recursive": true});
    const modelFileLengths: Map<string, number> = new Map();
    const modelBusinessData = new Map();
    const modelNames = new Map(models.map(rmw => {
        return [
            rmw.wkrm.graphId,
            rmw.wkrm.modelClassName
        ];
    }));
    const resources = await Promise.all(assetMetadata.map(async (asset) => {
        const businessDataDir = `${outputDir}/definitions/business_data`;
        const resourceFile = safeJoinPath(businessDataDir, `${asset.slug}.json`);
        if (!fs.existsSync(resourceFile)) {
            console.warn("Missing resource file", resourceFile, "referenced in metadata");
            return [0, undefined];
        }
        const content = await fs.promises.readFile(resourceFile, 'utf-8');
        const resource = await safeJsonParseFile(resourceFile);
        return [content.length, resource];
    }));
    for (const [contentLength, resource] of resources) {
        if (!resource) {
            continue;
        }
        const graphId = resource.resourceinstance.graph_id;
        const end = (modelFileLengths.get(graphId) || 0) + (contentLength as number);
        modelFileLengths.set(graphId, end);
        const chunk = Math.floor(end / CHUNK_SIZE_CHARS);
        let resourceFile = modelBusinessData.get(`${graphId}:${chunk}`);
        if (resourceFile === undefined) {
            resourceFile = {
                business_data: {resources: []}
            }
            modelBusinessData.set(`${graphId}:${chunk}`, resourceFile);
        }
        resourceFile.business_data.resources.push(resource);
    }

    // Write chunked business data files
    await Promise.all([...modelBusinessData].map(([code, businessData]) => {
        const [graphId, chunk] = code.split(':');
        if (businessData.business_data.resources.length === 0) {
            return;
        }
        const modelName = modelNames.get(graphId);
        if (!modelName) {
            console.warn("Found business data for unknown model", graphId);
            return;
        }
        return fs.promises.writeFile(`${outputDir}/definitions/business_data/${modelName}_${chunk}.json`, `
            {
                "business_data": {
                    "resources": [
                        ${businessData.business_data.resources.map((res: any) => JSON.stringify(res)).join(",\n")}
                    ]
                }
            }
        `);
    }));
}

function checkMissingBranches(branches: Set<string>, branchesFound: Set<string>): void {
    const missingBranches = [...branches].filter(pubId => !branchesFound.has(pubId));
    if (missingBranches.length) {
        console.log("Branches missing (publication IDs):", ...missingBranches);
    }
}

/** Writes the Arches-importable business data, chunked by model, and reports branches that were not found. */
export const archesBusinessDataEmitter: Indexer = {
    name: "arches-business-data",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
        const { assetMetadata } = preindexResult(ctx, "the arches-business-data emitter");
        const { models, branches, branchesFound } = sharedResult<GraphsResult>(ctx, "graphs", "the arches-business-data emitter");
        await generateArchesBusinessData(assetMetadata, models, ctx.outDir);
        checkMissingBranches(branches, branchesFound);
        return {};
    },
};
