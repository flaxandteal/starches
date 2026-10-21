import type { BuildContext, Emitter } from "@starches/contracts";

import { archesBusinessDataEmitter } from "./arches-business-data";
import { cardsEmitter } from "./cards";
import { filterLabelsEmitter } from "./filter-labels";
import { graphsEmitter, sharedResult, type GraphsResult } from "./graphs";
import { pagePlansEmitter } from "./page-plans";
import { pagefindEmitter } from "./pagefind";
import { referenceDataEmitter } from "./reference-data";
import type { CardField } from "../search-definition";
import { resourceIndexesEmitter } from "./resource-indexes";
import { spatialEmitter } from "./spatial";

export { pagefindEmitter, pagefindResult, type PagefindResult } from "./pagefind";
export { spatialEmitter } from "./spatial";

export interface EmitterOptions {
  /** Preindex files to index; null reads all of prebuild/preindex. */
  files: string[] | null;
  definitionsDir: string;
  allowMissingIds: boolean;
}

/** Graphs come first: the emitters after them read the models. */
function graphEmitters({ definitionsDir }: EmitterOptions): Emitter[] {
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
export function defaultEmitters(options: EmitterOptions): Emitter[] {
  const { files, allowMissingIds } = options;
  return [pagefindEmitter({ files, allowMissingIds, ids: true }), spatialEmitter, ...graphEmitters(options)];
}

/** The emitters for a build that Arches imports: no map layers or ids, plus the chunked business data. */
export function archesEmitters(options: EmitterOptions): Emitter[] {
  const { files, allowMissingIds } = options;
  return [
    pagefindEmitter({ files, allowMissingIds, ids: false }),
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
