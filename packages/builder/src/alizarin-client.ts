import * as fs from "fs";
import { staticTypes, client, RDM, graphManager, staticStore } from 'alizarin/inline';

import type { GraphConfiguration } from './types';
import { assetFunctions } from './assets';
import { getFilesForRegex } from './utils';

export async function initAlizarin(resourcesFiles: string[] | null, modelFiles: GraphConfiguration['models']) {
    const archesClient = new client.ArchesClientLocal({
        graphIdToGraphFile: ((graphId: string) => modelFiles?.[graphId] && `prebuild/graphs/resource_models/${modelFiles[graphId].name}`),
        graphToGraphFile: ((graph: staticTypes.StaticGraphMeta) => graph.name ? `prebuild/graphs/resource_models/${graph.name}.json` : ""),
        graphIdToResourcesFiles: (async function* (graphId: string) {
          const sources = assetFunctions.config?.sources;
          if (sources) {
            for (const source of sources) {
              if (source.searchFor && source.searchFor.includes(graphId)) {
                for await (const match of await getFilesForRegex("prebuild/business_data", source.resources)) {
                  yield match;
                }
              }
            }
          }
          if (resourcesFiles) {
            for (const r of resourcesFiles) {
              yield r;
            }
          }
        }),
        collectionIdToFile: ((collectionId: string) => `prebuild/reference_data/collections/${collectionId}.json`),
    });
    (archesClient as any).fs = fs;
    // The models come from site config, not a graphs.json file, so the client is handed them rather than a path.
    archesClient.getGraphs = async () => new client.GraphResult({ models: modelFiles ?? {} } as any);
    graphManager.archesClient = archesClient;
    staticStore.archesClient = archesClient;
    RDM.archesClient = archesClient;
    return graphManager;
}
