import "../../scripts/setup-pagefind-env.js";
import type { BuildContext, Indexer } from "@starches/contracts";

import { archesBusinessDataEmitter } from "./arches-business-data";
import { cardsEmitter } from "./cards";
import { filterLabelsEmitter } from "./filter-labels";
import { graphsEmitter, sharedResult, type GraphsResult } from "./graphs";
import { pagePlansEmitter } from "./page-plans";
import { referenceDataEmitter } from "./reference-data";
import type { CardField } from "../search-definition";
import { resourceIndexesEmitter } from "./resource-indexes";
import { spatialEmitter, type MapIndexConfig } from "@starches/map/indexer/spatial";
import { pagefindEmitter } from "@starches/pagefind/indexer/emitter";

export { pagefindEmitter, pagefindResult, type PagefindResult } from "@starches/pagefind/indexer/emitter";
export { spatialEmitter, type MapIndexConfig } from "@starches/map/indexer/spatial";

export interface EmitterOptions {
  definitionsDir: string;
  allowMissingIds: boolean;
  /** `indexes.map` from prebuild.json. */
  map?: MapIndexConfig;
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

/** The emitters for a normal build: search index, map layers, definitions. */
export function defaultEmitters(options: EmitterOptions): Indexer[] {
  const { allowMissingIds, map } = options;
  return [pagefindEmitter({ allowMissingIds }), spatialEmitter(map), ...graphEmitters(options)];
}

/** The emitters for a build that Arches imports: no map layers, plus the chunked business data. */
export function archesEmitters(options: EmitterOptions): Indexer[] {
  const { allowMissingIds } = options;
  return [
    pagefindEmitter({ allowMissingIds }),
    ...graphEmitters(options),
    archesBusinessDataEmitter,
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
