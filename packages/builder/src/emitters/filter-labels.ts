import fs from "fs";
import { graphManager, staticStore } from "alizarin/inline";
import type { Indexer } from "@starches/contracts";

import { initAlizarin } from "../alizarin-client";
import { assetFunctions } from "../assets";
import { safeJsonParseFile } from "../safe-utils";
import { preindexResult } from "../preindex-loader";

/**
 * Resolve registry slugs to human-readable names via alizarin and write
 * the mapping as filter-labels.json alongside the pagefind index.
 */
async function generateFilterLabels(
    registriesSet: Set<string>,
    outputDir: string,
    includePrivate: boolean,
): Promise<Record<string, string>> {
    if (registriesSet.size === 0) return {};

    const modelFiles = assetFunctions.getModelFiles();

    // All business data files — alizarin filters by graph_id internally
    const businessDataFiles = (await fs.promises.readdir('prebuild/business_data'))
        .filter(f => f.endsWith('.json'))
        .map(f => `prebuild/business_data/${f}`);

    await initAlizarin(businessDataFiles, modelFiles);
    await graphManager.initialize({ graphs: null, eagerLoadGraphs: false, defaultAllowAllNodegroups: includePrivate });

    if (!graphManager.wkrms.has("Registry")) {
        throw new Error(`The search definition sets "registries" (found ${[...registriesSet].join(', ')}), but the site has no graph named Registry to name them from`);
    }
    await graphManager.loadGraph("Registry", includePrivate);
    const RegistryModel = await graphManager.get("Registry", includePrivate);
    const registryGraphId = RegistryModel.wkrm.graphId;

    // Load business data into the registry and collect refs for Registry resources
    const registryRefs: Array<{ resourceinstanceid: string }> = [];
    const useWasmLoader = typeof staticStore.registry.loadFromBusinessDataBytes === 'function';

    for (const filename of businessDataFiles) {
        if (useWasmLoader) {
            const buffer = await fs.promises.readFile(filename);
            const refs = staticStore.registry.loadFromBusinessDataBytes(buffer, true, true);
            registryRefs.push(
                ...refs.filter((r: any) => r.graph_id === registryGraphId)
            );
        } else {
            const data = await safeJsonParseFile<any>(filename);
            const resources = data?.business_data?.resources;
            if (Array.isArray(resources)) {
                for (const r of resources) {
                    if (r.resourceinstance?.graph_id === registryGraphId) {
                        registryRefs.push({
                            resourceinstanceid: r.resourceinstance.resourceinstanceid,
                        });
                    }
                }
            }
        }
    }

    const slugToName: Record<string, string> = {};
    for (const ref of registryRefs) {
        const instance = await RegistryModel.find(ref.resourceinstanceid);
        const slug = await instance.getSlug();
        const name = await instance.getName();
        if (slug && name && registriesSet.has(slug)) {
            slugToName[slug] = name;
        }
    }

    const unresolved = [...registriesSet].filter(s => !slugToName[s]);
    if (unresolved.length > 0) {
        console.warn(
            `Could not resolve names for ${unresolved.length} registries:`,
            unresolved.join(', ')
        );
    }

    if (Object.keys(slugToName).length > 0) {
        await fs.promises.writeFile(
            `${outputDir}/pagefind/filter-labels.json`,
            JSON.stringify({ tags: slugToName }, null, 2)
        );
        console.log(
            `Generated filter-labels.json with ${Object.keys(slugToName).length} registry names`
        );
    }
    return slugToName;
}

/** Writes the registry labels to pagefind/filter-labels.json and leaves them in `ctx.shared.labels`. */
export const filterLabelsEmitter: Indexer = {
    name: "filter-labels",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
        const { registriesSet } = preindexResult(ctx, "the filter-labels emitter");
        ctx.shared.labels = await generateFilterLabels(registriesSet, ctx.outDir, ctx.includePrivate);
        return {};
    },
};
