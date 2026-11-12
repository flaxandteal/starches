import "../../scripts/setup-pagefind-env.js";
import path from "path";
import { pathToFileURL } from "url";
import { configFileFor } from "@starches/contracts/node";
import type { BuildContext, Indexer, PrebuildConfig } from "@starches/contracts";

import { archesBusinessDataEmitter } from "./arches-business-data";
import { cardsEmitter } from "./cards";
import { filterLabelsEmitter } from "./filter-labels";
import { graphsEmitter, type GraphsResult } from "./graphs";
import { sharedResult } from "../safe-utils";
import { pagePlansEmitter } from "./page-plans";
import { referenceDataEmitter } from "./reference-data";
import type { CardField } from "../search-definition";
import { resourceIndexesEmitter } from "./resource-indexes";
import { spatialEmitter, type MapIndexConfig } from "@starches/map/indexer/spatial";
import { pagefindEmitter } from "@starches/pagefind/indexer/emitter";

export { spatialEmitter, type MapIndexConfig } from "@starches/map/indexer/spatial";

/** An indexer with its options from `indexes.<key>` in the site config (`{}` for the core emitters). */
export interface PlannedIndexer {
  key: string;
  indexer: Indexer;
  config: Record<string, unknown>;
}

/** `indexes` in the site config: an entry is an indexer's options plus `use`, or false to leave a default indexer out. */
export type IndexesConfig = NonNullable<PrebuildConfig["indexes"]>;

export interface EmitterOptions {
  definitionsDir: string;
  indexes?: IndexesConfig;
  /** Where a `use` module path is resolved from. */
  siteDir: string;
  /** An Arches build: no map layers, plus the chunked business data. */
  forArches: boolean;
}

const BUILT_IN_INDEXERS: Record<string, (options: Record<string, unknown>) => Indexer> = {
  pagefind: () => pagefindEmitter(),
  map: (options) => spatialEmitter({ slimFgb: true, ...options } as MapIndexConfig),
};

/** The indexers `indexes` names, after pagefind and map, which run unless set to false. */
async function toolIndexers({ indexes, siteDir, forArches }: EmitterOptions): Promise<PlannedIndexer[]> {
  const planned: PlannedIndexer[] = [];
  const entries: IndexesConfig = { pagefind: {}, map: {}, ...indexes };
  for (const [key, entry] of Object.entries(entries)) {
    if (!entry || key === "cards") continue;
    const { use = key, ...config } = entry;
    if (forArches && use === "map") continue;
    const builtIn = BUILT_IN_INDEXERS[use];
    const indexer = builtIn ? builtIn(config) : await loadIndexer(key, use, siteDir);
    planned.push({ key, indexer, config });
  }
  return planned;
}

async function loadIndexer(key: string, use: string, siteDir: string): Promise<Indexer> {
  const file = path.resolve(siteDir, use);
  try {
    return (await import(pathToFileURL(file).href)).default as Indexer;
  } catch (error) {
    throw new Error(`${configFileFor(siteDir, "indexes")}: indexes.${key}.use: "${use}" is not a built-in indexer (${Object.keys(BUILT_IN_INDEXERS).join(", ")}) and ${file} could not be loaded: ${(error as Error).message}`);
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

/** The tool indexers from `indexes`, then the definitions emitters, then for Arches the business data. */
export async function plannedIndexers(options: EmitterOptions): Promise<PlannedIndexer[]> {
  const core = [...graphEmitters(options), ...(options.forArches ? [archesBusinessDataEmitter] : [])];
  return [
    ...await toolIndexers(options),
    ...core.map((indexer) => ({ key: indexer.name, indexer, config: indexer === cardsEmitter ? { ...options.indexes?.cards } : {} })),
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
