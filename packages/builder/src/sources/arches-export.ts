import * as fs from "fs";
import * as path from "path";
import { viewModels } from "alizarin/inline";
import type { ArchesJson, BuildContext, Source, SourceRecord } from "@starches/contracts";

import { assetFunctions } from "../assets";
import { initAlizarin } from "../alizarin-client";
import { SITE_FILE } from "@starches/contracts/node";
import { safeJsonParseFile } from "../safe-utils";
import { getFilesForRegex } from "../utils";
import type { GraphConfiguration, PrebuildSource } from "../types";
import type { WarningCollector } from "../warning-collector";

export const PREBUILD_DIR = "prebuild";

/** A resource from the export, still holding the live Alizarin instance the stages read. */
export interface ArchesExportRecord extends SourceRecord {
  asset: any;
}

/** Today's input: Arches JSON exports under the prebuild folder, read through Alizarin. */
export class ArchesExportSource implements Source {
  name: string;

  constructor(
    private graphManager: any,
    resourceFile: string,
    private resourceFiles: string[],
    private includePrivate: boolean = false,
    private lazy: boolean = false,
  ) {
    this.name = path.basename(resourceFile);
  }

  async *graphs(): AsyncIterable<ArchesJson> {
    const models = assetFunctions.getModelFiles();
    for (const entry of Object.values(models)) {
      yield await safeJsonParseFile<ArchesJson>(`${PREBUILD_DIR}/graphs/resource_models/${entry.name}`);
    }
  }

  async *records(_ctx?: BuildContext): AsyncIterable<ArchesExportRecord> {
    await this.graphManager.initialize({ graphs: null, defaultAllowAllNodegroups: this.includePrivate });
    for await (const asset of assetFunctions.getAllFrom(this.graphManager, this.resourceFiles, this.includePrivate, this.lazy)) {
      yield { graphId: asset.__.wkrm.graphId, resource: asset.$.resource, asset };
    }
  }
}

async function ensureAssetFunctionsInitialized(): Promise<GraphConfiguration> {
  if (!assetFunctions.config || !assetFunctions.graphs) {
    await assetFunctions.initialize();
  }

  if (!assetFunctions.graphs) {
    throw Error(`You need to set up models in ${SITE_FILE} first`);
  }
  if (!assetFunctions.config) {
    throw Error(`You need to set up ${SITE_FILE} first`);
  }

  if (assetFunctions.config.customDatatypes) {
    for (const [datatype, substitute] of Object.entries(assetFunctions.config.customDatatypes)) {
      viewModels.CUSTOM_DATATYPES.set(datatype, substitute);
    }
  }

  return assetFunctions.graphs;
}

/** Expands a `%` resource file pattern and any configured dependencies, then starts Alizarin over them. */
export async function openArchesExport(resourceFile: string, warningCollector?: WarningCollector) {
  const graphs = await ensureAssetFunctionsInitialized();

  let resourceFiles = [];
  resourceFile = path.normalize(resourceFile);
  if (resourceFile.indexOf('%') !== -1) {
    let i = 0;
    let filename;
    let complete = false;
    while (!complete) {
      filename = resourceFile.replace('%', `${i}`);
      try {
        await fs.promises.access(filename)
        resourceFiles.push(filename);
      } catch {
        complete = true;
      }
      i += 1;
    }
  } else {
    resourceFiles = [resourceFile];
  }
  console.log("Resource files:", resourceFiles);
  const sources = assetFunctions.config?.sources;
  let resourceSource: PrebuildSource | undefined;
  if (sources) {
    for (const source of sources) {
      if (resourceFile.match(source.resources)) {
        if (resourceSource) {
          console.warn("Resource file matches multiple sources:", resourceSource.resources, source.resources, "<- taking the first");
          continue;
        }
        console.log(`Found matching source in ${SITE_FILE}:`, source.resources);
        resourceSource = source;
        if (source.dependencies) {
          for (const dependency of source.dependencies) {
            for await (const match of await getFilesForRegex(`${PREBUILD_DIR}/business_data`, dependency)) {
              console.log("Dependency added:", match);
              resourceFiles.push(match);
            }
          }
        }
      }
    }
  }
  const graphManager = await initAlizarin(resourceFiles, graphs.models || {});
  if (warningCollector) {
    assetFunctions.setWarningCollector(warningCollector);
  }
  return { graphManager, resourceFile, resourceFiles };
}
