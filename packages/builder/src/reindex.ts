import type { BuildContext, IndexEntry } from "@starches/contracts";
import { validateOutputs } from "@starches/contracts/node";

import { archesEmitters, defaultEmitters, manifestParts } from "./emitters";
import { buildManifest, writeManifest } from "./manifest";
import { runEmitters } from "./run-emitters";
import { FOR_ARCHES } from "./config";
import { assetFunctions } from "./assets";
import { loadPreindex } from "./preindex-loader";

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

    const ctx: BuildContext = { outDir: outputDir, workDir: process.cwd(), includePrivate, minify, warn: console.warn, shared: {} };
    ctx.shared.preindex = await loadPreindex(files, includePrivate);
    await assetFunctions.initialize();
    const options = { definitionsDir, allowMissingIds, map: assetFunctions.config?.indexes?.map };
    const emitters = FOR_ARCHES ? archesEmitters(options) : defaultEmitters(options);
    const emitted = await runEmitters(noEntries(), emitters, ctx);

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
