import type { BuildContext, Indexer, IndexEntry } from "@starches/contracts";
import type { Feature } from "geojson";

import { assetFunctions } from "@starches/builder/assets";
import { checkIdentities } from "@starches/builder/ids";
import { catalogueHashes, getLocations } from "@starches/map/indexer/locations";
import { buildPagefind } from "./pagefind";
import { preindexResult } from "@starches/builder/preindex-loader";
import type { Asset } from "@starches/builder/types";

/** What the pagefind emitter leaves in `ctx.shared.pagefind` for later emitters and `reindex`. */
export interface PagefindResult {
  assetMetadata: Asset[];
  registriesSet: Set<string>;
  /** Located entries with their features; the hashes are valid only within this build. */
  locations: [IndexEntry, Feature][];
  hashes: {[slug: string]: string};
}

/** The pagefind emitter's result, or an error naming the emitter that asked too early. */
export function pagefindResult(ctx: BuildContext, asker: string): PagefindResult {
  const result = ctx.shared.pagefind as PagefindResult | undefined;
  if (!result) {
    throw new Error(`${asker} needs the pagefind emitter to run first: no catalogue hashes in ctx.shared`);
  }
  return result;
}

interface PagefindOptions {
  allowMissingIds: boolean;
}

/** Builds the search index and finds the located records. */
export function pagefindEmitter({ allowMissingIds }: PagefindOptions): Indexer {
  return {
    name: "pagefind",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
      const preindex = preindexResult(ctx, "the pagefind emitter");
      const { assetMetadata, registriesSet } = preindex;
      const { index } = await buildPagefind(preindex, ctx.outDir, ctx.includePrivate);
      const hashes = assetMetadata.length > 0 ? await catalogueHashes(index) : {};
      const locations = assetMetadata.length > 0
        ? await getLocations(hashes, assetMetadata, ctx.includePrivate)
        : [];
      if (assetMetadata.length === 0) {
        ctx.warn("No asset metadata was found");
      }

      await assetFunctions.initialize();
      checkIdentities(assetMetadata, allowMissingIds || assetFunctions.config?.allowMissingIds === true);

      ctx.shared.pagefind = { assetMetadata, registriesSet, locations, hashes } satisfies PagefindResult;

      return { outputs: { text: { path: "pagefind" } }, files: { text: "pagefind" }, client: {} };
    },
  };
}
