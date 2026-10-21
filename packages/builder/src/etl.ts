import * as path from 'path';
import * as fs from "fs";
import { version, slugify, viewModels, tracing } from 'alizarin/inline';
// Import CLM to register display serializers for reference datatypes
import '@alizarin/clm';
import '@alizarin/filelist';

// Set up tracing
const tracer = tracing.getTracer('starches-builder', version);
// Global summary (accumulates across entire run)
const globalSummaryExporter = new tracing.SummaryExporter();
tracing.addGlobalExporter(globalSummaryExporter.export);

import { Asset } from './types.ts';
import { getFilesForRegex } from './utils.ts';
import { initAlizarin } from './alizarin-client.ts';

import { assetFunctions } from './assets';
import { safeJsonParse } from './safe-utils';
import { WarningCollector } from './warning-collector';
import type { GraphConfiguration, PrebuildSource, RecordContext } from './types';
import { recordStages, runStages } from './stages/index';
import { DESCRIPTOR_FAILED } from './stages/descriptors';
import { VERSION_SUFFIX_STRIPPED } from './stages/version-suffix';
import { getProgressDisplay, enableProgress } from './progress.ts';

/**
 * Initialize asset functions and validate configuration
 */
async function ensureAssetFunctionsInitialized(): Promise<GraphConfiguration> {
  if (!assetFunctions.config || !assetFunctions.graphs) {
    await assetFunctions.initialize();
  }

  if (!assetFunctions.graphs) {
    throw Error("You need to set up prebuild/graphs.json first");
  }
  if (!assetFunctions.config) {
    throw Error("You need to set up prebuild/prebuild.json first");
  }

  if (assetFunctions.config.customDatatypes) {
    for (const [datatype, substitute] of Object.entries(assetFunctions.config.customDatatypes)) {
      viewModels.CUSTOM_DATATYPES.set(datatype, substitute);
    }
  }

  return assetFunctions.graphs;
}

const warnings = new Map<string, number>();
const sharedValues: Record<string, unknown> = {};

async function processAsset(assetPromise: Promise<viewModels.ResourceInstanceViewModel<any>>, resourcePrefix: string | undefined, includePrivate: boolean=false, minify: boolean=false, siteDir: string='docs'): Promise<Asset | null> {
  return tracer.startActiveSpan('processAsset', async (span: any) => {
    // ViewModel internals (__.wkrm, $.resource, $.wasmWrapper) are dynamically
    // typed and not fully expressed in alizarin's strict TS declarations.
    const asset: any = await assetPromise;
    span.setAttribute('asset.id', asset.id || 'unknown');
    const ctx: RecordContext = {
      outDir: siteDir, workDir: process.cwd(), includePrivate, minify, resourcePrefix, siteDir,
      warn: (message) => warnings.set(message, (warnings.get(message) ?? 0) + 1),
      shared: sharedValues,
    };
    const state = await runStages(recordStages, { graphId: asset.__.wkrm.graphId, resource: asset.$.resource, asset, span }, ctx);
    if (!state) return null;
    span.setAttribute('asset.slug', state.meta!.slug);
    return state.meta!;
  });
}

/**
 * Streaming JSON array writer. Writes a valid JSON array to disk incrementally
 * so that the full array never needs to be held in memory.
 */
export class JsonArrayWriter {
  private stream: fs.WriteStream;
  private tmpPath: string;
  private first = true;
  public count = 0;

  constructor(private filePath: string) {
    this.tmpPath = `${filePath}.tmp`;
    this.stream = fs.createWriteStream(this.tmpPath);
    this.stream.write('[\n');
  }

  write(item: any): void {
    if (!this.first) this.stream.write(',\n');
    this.stream.write(JSON.stringify(item, null, 2));
    this.first = false;
    this.count++;
  }

  /** Finishes the stream, then renames the tmp file over the target so readers never see a partial file. */
  async close(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.stream.on('finish', resolve);
      this.stream.on('error', reject);
      this.stream.write('\n]');
      this.stream.end();
    });
    await fs.promises.rename(this.tmpPath, this.filePath);
  }

  /** Discards the tmp file, leaving any previous good file in place. */
  async abort(): Promise<void> {
    // A stream already closed or destroyed never emits 'close' again, so waiting for it would hang the build.
    if (!this.stream.closed && !this.stream.destroyed) {
      await new Promise<void>((resolve) => {
        this.stream.on('close', resolve);
        this.stream.destroy();
      });
    }
    await fs.promises.rm(this.tmpPath, { force: true });
  }
}

export async function buildPreindex(graphManager: any, resourceFile: string | null, allResourceFiles: string[], resourcePrefix: string | undefined, includePrivate: boolean=false, lazy: boolean=false, minify: boolean=false, siteDir: string='docs') {
    await graphManager.initialize({ graphs: null, defaultAllowAllNodegroups: includePrivate });
    log("Loading for preindex: " + resourceFile);
    if (includePrivate) {
      log("Building for NON-PUBLIC assets");
    }
    log("Starting resource processing...");

    if (!resourceFile) {
      throw Error("Resource file is required for preindexing");
    }

    // Set up output paths and directories before the processing loop so we
    // can stream results to disk instead of accumulating them in memory.
    let preindexFile: string;
    let fgbFile: string;
    await fs.promises.mkdir('prebuild/fgb', {"recursive": true});
    await fs.promises.mkdir('prebuild/preindex', {"recursive": true});
    if (resourceFile) {
      preindexFile = `prebuild/preindex/${path.basename(resourceFile)}.pi`;
      fgbFile = `prebuild/fgb/REGISTER---${path.basename(resourceFile, '.json')}.json`;
    } else {
      preindexFile = `prebuild/preindex/ix.pi`;
      fgbFile = `prebuild/preindex/REGISTER---ix.json`;
    }

    // Stream asset metadata to disk per-batch instead of accumulating in arrays.
    const piWriter = new JsonArrayWriter(preindexFile);

    const registries: {[key: string]: [number, number][]} = {};

    try {
      // getAllFrom now returns an async generator to avoid accumulating all resources in memory
      const assetGenerator = assetFunctions.getAllFrom(graphManager, allResourceFiles, includePrivate, lazy);

      // Batch size for parallel processing
      const n = 10;
      let batchAssets: any[] = [];
      let totalProcessed = 0;
      let batchNumber = 0;

      function addFeatures(asset: Asset) {
        const assetRegistries = safeJsonParse<string[]>(asset.meta.registries, `asset ${asset.slug} registries`);
        assetRegistries.forEach((reg: string) => {
          if (asset.meta.location) {
            if (!registries[reg]) {
              registries[reg] = [];
            }
            const location = safeJsonParse(asset.meta.location, `asset ${asset.slug} location`);
            registries[reg].push(location);
          }
        });
      }

      // Process resources as they arrive from the generator
      for await (const asset of assetGenerator) {
        batchAssets.push(asset);

        // Process when we have a full batch
        if (batchAssets.length >= n) {
          progress('batch-processing', 'Processing assets', totalProcessed, totalProcessed + 100); // Estimate

          let assetBatch: Asset[] = await tracer.startActiveSpan('processBatch', { 'batch.index': batchNumber, 'batch.size': batchAssets.length }, async () => {
            const results = await Promise.all(batchAssets.map(a => processAsset(Promise.resolve(a), resourcePrefix, includePrivate, minify, siteDir)));
            return results.filter(a => a !== null);
          });

          // Release WASM memory for processed resources to prevent memory exhaustion
          for (const processedAsset of batchAssets) {
            try {
              processedAsset.$?.release?.();
            } catch (e) {
              // Ignore release errors - resource may already be cleaned up
            }
          }

          assetBatch.map((a: Asset) => a.meta && a.meta.geometry ? addFeatures(a) : null);
          for (const a of assetBatch) {
            piWriter.write(a);
          }

          totalProcessed += batchAssets.length;
          batchNumber++;
          batchAssets = [];
        }
      }

      // Process any remaining assets in the final partial batch
      if (batchAssets.length > 0) {
        let assetBatch: Asset[] = await tracer.startActiveSpan('processBatch', { 'batch.index': batchNumber, 'batch.size': batchAssets.length }, async () => {
          const results = await Promise.all(batchAssets.map(a => processAsset(Promise.resolve(a), resourcePrefix, includePrivate, minify, siteDir)));
          return results.filter(a => a !== null);
        });

        // Release WASM memory for processed resources
        for (const processedAsset of batchAssets) {
          try {
            processedAsset.$?.release?.();
          } catch (e) {
            // Ignore release errors
          }
        }

        assetBatch.map((a: Asset) => a.meta && a.meta.geometry ? addFeatures(a) : null);
        for (const a of assetBatch) {
          piWriter.write(a);
        }

        totalProcessed += batchAssets.length;
      }

      log(`Processed ${totalProcessed} assets total`);
      const descriptorFailures = warnings.get(DESCRIPTOR_FAILED) ?? 0;
      if (descriptorFailures > 0) {
        log(`Warning: ${descriptorFailures} resource(s) failed descriptor recomputation`);
      }
      const versionStripped = warnings.get(VERSION_SUFFIX_STRIPPED) ?? 0;
      if (versionStripped > 0) {
        log(`Warning: stripped version suffix from ${versionStripped} resource name(s) — graph export is missing descriptor_types, so names cannot be recomputed from tiles. Export descriptor_types in the graph JSON to fix this properly.`);
      }

    await piWriter.close();
    } catch (err) {
      await piWriter.abort();
      throw err;
    }

    const promises: Promise<void>[] = [];
    if (piWriter.count > 0) {
      for (const [registry, points] of Object.entries(registries)) {
        if (points.length > 0) {
          promises.push(fs.promises.writeFile(
            fgbFile.replace('REGISTER', slugify(registry)), JSON.stringify(points)
          ));
        }
      }
    }
    await Promise.all(promises);
}

async function buildOnePreindex(resourceFile: string, resourcePrefix: string, includePrivate: boolean=false, lazy: boolean=false, minify: boolean=false, warningCollector?: WarningCollector, siteDir: string='docs') {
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
        console.log("Found matching source in prebuild.json:", source.resources);
        resourceSource = source;
        if (source.dependencies) {
          for (const dependency of source.dependencies) {
            for await (const match of await getFilesForRegex("prebuild/business_data", dependency)) {
              console.log("Dependency added:", match);
              resourceFiles.push(match);
            }
          }
        }
      }
    }
  }
  const gm = await initAlizarin(resourceFile ? resourceFiles : null, graphs.models || {});
  if (warningCollector) {
    assetFunctions.setWarningCollector(warningCollector);
  }
  await buildPreindex(gm, resourceFile || null, resourceFiles, resourcePrefix, includePrivate, lazy, minify, siteDir);
}

// Helper to log to either progress display or console
function log(message: string) {
  const display = getProgressDisplay();
  display.log(message);
}

// Helper to update progress
function progress(id: string, label: string, current: number, total: number) {
  const display = getProgressDisplay();
  display.progress(id, label, current, total);
}

export async function etl(resourceFile: string, resourcePrefix: string | undefined, includePrivate: boolean=false, useTui: boolean=false, lazy: boolean=false, showSummary: boolean=false, verbose: boolean=false, minify: boolean=false, buildRosMadair: boolean=false, rosMadairBin: string="build_from_prebuild", rosMadairOutput: string="docs/static/ros-madair", siteDir: string="docs") {
  if (!resourceFile.endsWith('.json')) {
    console.error(`Tried to run with a non .json file: ${resourceFile}`);
    process.exit(1);
  }

  if (useTui) {
    enableProgress();
  }

  // Reset global summary at start of run
  globalSummaryExporter.reset();

  const warningCollector = new WarningCollector(verbose);

  try {
    log("Pre-indexing " + resourceFile);
    await buildOnePreindex(resourceFile, resourcePrefix || "", includePrivate, lazy, minify, warningCollector, siteDir);

    if (buildRosMadair) {
      log("Building Rós Madair index...");
      const { buildRosMadairIndex } = await import('./ros-madair.ts');
      await buildRosMadairIndex({
        prebuildDir: `${siteDir}/definitions`,
        outputDir: rosMadairOutput,
        bin: rosMadairBin,
      });
      log("Rós Madair index built.");
    }

    if (useTui) {
      getProgressDisplay().finish();
    }

    warningCollector.printSummary();

    // Print final summary if requested
    if (showSummary) {
      tracing.flushAll();
      // Collect Rust and alizarin JS timings into the summary
      tracing.collectAllTimings(globalSummaryExporter);
      console.log('\n');
      globalSummaryExporter.printSummary('FINAL - All Batches Combined');
    }
  } catch (error) {
    // Restore console if TUI was enabled
    if (useTui) {
      getProgressDisplay().cleanup();
    }
    throw error;
  }
}

// Export helpers for use in other modules
export { log, progress };
