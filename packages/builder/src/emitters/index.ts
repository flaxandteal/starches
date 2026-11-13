import "../../scripts/setup-pagefind-env.js";
import path from "path";
import { pathToFileURL } from "url";
import { configFileFor, sharedResult } from "@starches/contracts/node";
import type { BuildContext, Indexer, PrebuildConfig } from "@starches/contracts";

import { archesBusinessDataEmitter } from "./arches-business-data";
import { cardsEmitter } from "./cards";
import { filterLabelsEmitter } from "./filter-labels";
import { graphsEmitter, type GraphsResult } from "./graphs";
import { pagePlansEmitter } from "./page-plans";
import { referenceDataEmitter } from "./reference-data";
import type { CardField } from "../search-definition";
import { resourceIndexesEmitter } from "./resource-indexes";
import { spatialEmitter, type MapIndexConfig } from "@starches/map/indexer";
import { pagefindEmitter } from "@starches/pagefind/indexer";

export { spatialEmitter, type MapIndexConfig } from "@starches/map/indexer";

/** An indexer with its options from the site config (`{}` for the core emitters). */
export interface PlannedIndexer {
  /** Where its options are set: `map.index`, `search.index`, `search.cards` or `indexes.<name>`. */
  key: string;
  indexer: Indexer;
  config: Record<string, unknown>;
}

/** `indexes` in the site config: the site's own indexers, each its options plus `use`, and the card store's options. */
export type IndexesConfig = NonNullable<PrebuildConfig["indexes"]>;

/** The site config keys that choose the indexers; false leaves a built-in one out. */
export interface IndexerSettings {
  indexes?: IndexesConfig;
  map?: { index?: false | MapIndexConfig };
  search?: { index?: false | Record<string, unknown> };
}

export interface EmitterOptions {
  definitionsDir: string;
  config?: IndexerSettings;
  /** Where a `use` module path is resolved from. */
  siteDir: string;
  /** An Arches build: no map layers, plus the chunked business data. */
  forArches: boolean;
}

/** Pagefind and the map, unless `search.index` or `map.index` is false, then the site's own indexers in `indexes`. */
async function toolIndexers({ config = {}, siteDir, forArches }: EmitterOptions): Promise<PlannedIndexer[]> {
  const planned: PlannedIndexer[] = [];
  const searchIndex = config.search?.index ?? {};
  if (searchIndex) planned.push({ key: "search.index", indexer: pagefindEmitter(), config: searchIndex });
  const mapIndex = config.map?.index ?? {};
  if (mapIndex && !forArches) {
    const join = mapIndex.join ?? (searchIndex ? "pagefind" : "record");
    if (join === "record" && searchIndex) {
      throw new Error(`${configFileFor(siteDir, "map.index")}: map.index.join: record cannot be used while the Pagefind indexer runs: map cards are looked up by Pagefind hash, so no map point could find its card. Remove join, or set search.index: false.`);
    }
    const options = { ...mapIndex, join };
    planned.push({ key: "map.index", indexer: spatialEmitter({ slimFgb: true, ...options }), config: options });
  }
  for (const [key, entry] of Object.entries(config.indexes ?? {})) {
    const { use = key, ...options } = entry;
    planned.push({ key: `indexes.${key}`, indexer: await loadIndexer(key, use, siteDir), config: options });
  }
  return planned;
}

async function loadIndexer(key: string, use: string, siteDir: string): Promise<Indexer> {
  const file = path.resolve(siteDir, use);
  try {
    return (await import(pathToFileURL(file).href)).default as Indexer;
  } catch (error) {
    throw new Error(`${configFileFor(siteDir, "indexes")}: indexes.${key}.use: ${file} could not be loaded: ${(error as Error).message}`);
  }
}

/** Graphs come first: the emitters after them read the models. */
function graphEmitters({ definitionsDir }: EmitterOptions): Indexer[] {
  return [
    graphsEmitter({ definitionsDir }),
    referenceDataEmitter,
    resourceIndexesEmitter,
    filterLabelsEmitter,
    pagePlansEmitter,
    cardsEmitter,
  ];
}

/** The tool indexers, then the definitions emitters, then for Arches the business data. */
export async function plannedIndexers(options: EmitterOptions): Promise<PlannedIndexer[]> {
  const core = [...graphEmitters(options), ...(options.forArches ? [archesBusinessDataEmitter] : [])];
  return [
    ...await toolIndexers(options),
    ...core.map((indexer) => ({ key: indexer === cardsEmitter ? "search.cards" : `indexes.${indexer.name}`, indexer, config: indexer === cardsEmitter ? { ...options.config?.search?.cards } : {} })),
  ];
}

/** The manifest inputs the emitters left in `ctx.shared`. */
export function manifestParts(ctx: BuildContext) {
  const { allMeta } = sharedResult<GraphsResult>(ctx, "graphs", "the manifest");
  return {
    models: allMeta.models,
    labels: sharedResult<Record<string, string>>(ctx, "labels", "the manifest"),
    pagePlans: sharedResult<string[]>(ctx, "pagePlans", "the manifest"),
    cards: sharedResult<{[graphId: string]: CardField[]}>(ctx, "cards", "the manifest"),
  };
}
