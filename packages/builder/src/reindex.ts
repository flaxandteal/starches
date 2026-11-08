import { assertSomePublic } from "./private-only";
import type { IndexContext, IndexEntry } from "@starches/contracts";
import { validateOutputs } from "@starches/contracts/node";

import { manifestParts, plannedIndexers } from "./emitters";
import { buildManifest, writeManifest } from "./manifest";
import { runEmitters } from "./run-emitters";
import { FOR_ARCHES } from "./config";
import { assetFunctions } from "./assets";
import { loadPreindex } from "./preindex-loader";
import { checkIdentities } from "./ids";
import { filterNames } from "./search-definition";

// The emitters build their own entries, so none are passed in.
async function* noEntries(): AsyncGenerator<IndexEntry> {}

/** Runs the emitters for this build mode, writes the manifest and checks the outputs against it. */
export async function reindex(
    files: string[] | null,
    definitionsDir: string,
    outputDir: string,
    includePrivate: boolean = false,
    minify: boolean=false,
    strictOutputs: boolean=false,
    allowMissingIds: boolean=false
): Promise<void> {
    console.log(`Reindex mode: ${FOR_ARCHES ? 'FOR_ARCHES (chunked Arches-importable output)' : 'normal (pagefind + FlatGeoBuf)'}`);

    const preindex = await loadPreindex(files, includePrivate);
    assertSomePublic(files?.length ?? 0, preindex.assetMetadata.length, includePrivate);
    await assetFunctions.initialize();
    const config = assetFunctions.config;
    checkIdentities(preindex.assetMetadata, allowMissingIds || config?.allowMissingIds === true);
    const ctx: Omit<IndexContext, "config"> = {
        outDir: outputDir, workDir: process.cwd(), includePrivate, minify, warn: console.warn, shared: { preindex },
        preindex, permittedModels: assetFunctions.getPermittedModels(), filterNames: filterNames(config),
    };
    const indexers = await plannedIndexers({ definitionsDir, indexes: config?.indexes, siteDir: ctx.workDir, forArches: FOR_ARCHES });
    console.log(`indexers: ${indexers.map(({ indexer }) => indexer.name).join(", ")}`);
    const emitted = await runEmitters(noEntries(), indexers, ctx);

    await writeManifest(outputDir, buildManifest({
        ...manifestParts(ctx),
        graphs: Object.fromEntries([...(assetFunctions.graphConfigs?.byGraphId ?? [])].map(
            ([graphId, { template, slugPrefixes }]) => [graphId, { template, slugPrefixes }]
        )),
        emitted,
    }));
    const report = await validateOutputs(outputDir);
    for (const { file, message } of report.warnings) console.warn(`output warning: ${file}: ${message}`);
    for (const { file, message } of report.errors) console.error(`output error: ${file}: ${message}`);
    if (strictOutputs && report.errors.length > 0) {
        throw new Error(`${report.errors.length} output errors (see above)`);
    }
}
