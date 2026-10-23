import fs from "fs";
import type { BuildContext } from "@starches/contracts";

import { assetFunctions } from "./assets";
import { safeJsonParse, safeJsonParseFile } from "./safe-utils";
import type { Asset } from "./types";

/** What `loadPreindex` leaves in `ctx.shared.preindex` for the emitters. */
export interface Preindex {
  assetMetadata: Asset[];
  registriesSet: Set<string>;
}

/** Reads the preindex files (all of prebuild/preindex when `files` is null) and collects the registries of the permitted models. */
export async function loadPreindex(files: string[] | null, includePrivate: boolean): Promise<Preindex> {
    console.log("loading", files ? `${files.length} files` : 'all');
    const loadedFiles = files ? files : await fs.promises.readdir('prebuild/preindex').then(
      (files) => files.filter(f => f.endsWith('.pi')).map(f => `prebuild/preindex/${f}`)
    );
    const assetMetadata: Asset[] = (await Promise.all(
      loadedFiles.map(f => safeJsonParseFile(f))
    )).flat();
    console.log("loaded", assetMetadata.length);

    const registriesSet: Set<string> = new Set();
    await assetFunctions.initialize();
    const publicModels = assetFunctions.getPermittedModels();
    for (const asset of assetMetadata) {
        if (!includePrivate && !publicModels.includes(asset.type)) {
            continue;
        }
        const registries = asset.meta.registries ? safeJsonParse<string[]>(asset.meta.registries, `asset ${asset.slug} registries`) : [];
        for (const registry of registries) {
            registriesSet.add(registry);
        }
    }
    return { assetMetadata, registriesSet };
}

/** The loaded preindex, or an error naming the emitter that asked before `reindex` loaded it. */
export function preindexResult(ctx: BuildContext, asker: string): Preindex {
  const result = ctx.shared.preindex as Preindex | undefined;
  if (!result) {
    throw new Error(`${asker} needs the preindex loaded first: nothing in ctx.shared.preindex`);
  }
  return result;
}
