import type { BuildContext, Indexer, IndexEntry, IndexOutput } from "@starches/contracts";
import type { Feature } from "geojson";

import { assetFunctions } from "../assets";
import { checkIdentities, idsEntries, writeIds } from "../ids";
import { catalogueHashes, getLocations } from "../locations";
import { buildPagefind } from "../pagefind";
import { preindexResult } from "../preindex-loader";
import type { Asset } from "../types";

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
  /** Write ids.json. */
  ids: boolean;
}

/** Builds the search index, finds the located records, and writes ids.json. */
export function pagefindEmitter({ allowMissingIds, ids }: PagefindOptions): Indexer {
  return {
    name: "pagefind",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
      const preindex = preindexResult(ctx, "the pagefind emitter");
      const { assetMetadata, registriesSet } = preindex;
      const { index } = await buildPagefind(preindex, ctx.outDir, ctx.includePrivate);
      const locations = assetMetadata.length > 0
        ? await getLocations(index, assetMetadata, ctx.includePrivate)
        : [];
      if (assetMetadata.length === 0) {
        ctx.warn("No asset metadata was found");
      }

      await assetFunctions.initialize();
      checkIdentities(assetMetadata, allowMissingIds || assetFunctions.config?.allowMissingIds === true);

      const hashes = assetMetadata.length > 0 ? await catalogueHashes(index) : {};
      ctx.shared.pagefind = { assetMetadata, registriesSet, locations, hashes } satisfies PagefindResult;

      const outputs: IndexOutput["outputs"] = { text: { path: "pagefind" } };
      const files: Record<string, string> = { text: "pagefind" };
      if (ids) {
        await writeIds(ctx.outDir, idsEntries(locations, assetMetadata, hashes));
        outputs.ids = { type: "ids", path: "ids.json", formatVersion: 1 };
        files.ids = "ids.json";
      }
      return { outputs, files, client: {} };
    },
  };
}
