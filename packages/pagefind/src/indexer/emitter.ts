import type { BuildContext, Indexer } from "@starches/contracts";
import * as pagefind from "pagefind";

import { buildPagefind } from "./pagefind";
import { safeJsonParse, sharedResult } from "@starches/contracts/node";
import type { Asset } from "@starches/builder/indexer";

/** What the pagefind emitter leaves in `ctx.shared.pagefind` for later emitters and `reindex`. */
export interface PagefindResult {
  assetMetadata: Asset[];
  registriesSet: Set<string>;
  /** Valid only within this build. */
  hashes: {[slug: string]: string};
}

/** The pagefind emitter's result, or an error naming the emitter that asked too early. */
export function pagefindResult(ctx: BuildContext, asker: string): PagefindResult {
  return sharedResult<PagefindResult>(ctx, "pagefind", asker);
}

/** Pagefind hash of every indexed record, keyed by slug. */
export function catalogueHashes(catalogue: pagefind.GetIndexCatalogueResponse): {[slug: string]: string} {
    if (!catalogue.entries) {
        throw Error(catalogue.errors.join("\n") || "No entries in catalogue");
    }
    return catalogue.entries.reduce((agg: {[key: string]: string}, [hash, entry]: [string, string]) => {
        const entryData = safeJsonParse<{ meta?: { slug?: string } }>(entry, `pagefind entry with hash ${hash}`);
        const slug = entryData.meta?.slug;
        if (slug) {
            agg[slug] = hash;
        }
        return agg
    }, {});
}

/** Builds the search index and catalogues each record's hash. */
export function pagefindEmitter(): Indexer {
  return {
    name: "pagefind",
    formatVersion: 1,
    configSchema: { type: "object", additionalProperties: false, properties: {} },
    requires: [],
    async build(_entries, ctx) {
      const assetMetadata = ctx.preindex.assetMetadata as Asset[];
      const { registriesSet } = ctx.preindex;
      const { catalogue } = await buildPagefind({ assetMetadata, registriesSet }, ctx.outDir, ctx.includePrivate, ctx.permittedModels, ctx.filterNames);
      const hashes = assetMetadata.length > 0 ? catalogueHashes(catalogue) : {};
      if (assetMetadata.length === 0) {
        ctx.warn("No asset metadata was found");
      }

      ctx.shared.pagefind = { assetMetadata, registriesSet, hashes } satisfies PagefindResult;

      return { outputs: { text: { path: "pagefind" } }, files: { text: "pagefind" }, client: {} };
    },
  };
}
