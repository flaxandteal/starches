import * as fs from "fs";
import * as path from "path";
import { version, slugify, tracing } from "alizarin/inline";
import { brand } from "@starches/contracts";

import type { Asset, RecordContext, RecordStage } from "./types";
import { runStages } from "./stages/index";
import { DESCRIPTOR_FAILED } from "./stages/descriptors";
import { VERSION_SUFFIX_STRIPPED } from "./stages/version-suffix";
import { safeJsonParse } from "@starches/contracts/node";
import { getProgressDisplay } from "./progress";
import type { ArchesExportRecord, ArchesExportSource } from "./sources/arches-export";

const tracer = tracing.getTracer(`${brand.slug}-builder`, version);

// Keeps WASM memory flat on large exports.
const BATCH_SIZE = 10;

/** Where the runner writes, relative to `ctx.workDir`. */
export interface RunOutputs {
  preindexDir: string;
  fgbDir: string;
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

/** Runs one record through the stages inside a tracing span; null if a stage drops it. */
async function processRecord(record: ArchesExportRecord, stages: RecordStage[], ctx: RecordContext): Promise<Asset | null> {
  return tracer.startActiveSpan("processAsset", async (span: any) => {
    span.setAttribute("asset.id", record.asset?.id || "unknown");
    const state = await runStages(stages, { ...record, span }, ctx);
    if (!state) return null;
    span.setAttribute("asset.slug", state.meta!.slug);
    return state.meta!;
  });
}

/** Runs every record of the source through the stages in batches, streaming the preindex and the per-register point files. */
export async function runRecords(source: ArchesExportSource, stages: RecordStage[], ctx: RecordContext, outputs: RunOutputs) {
  const display = getProgressDisplay();
  const warningCounts = new Map<string, number>();
  const runCtx: RecordContext = {
    ...ctx,
    warn: (message) => {
      warningCounts.set(message, (warningCounts.get(message) ?? 0) + 1);
      ctx.warn(message);
    },
  };

  const preindexDir = path.join(ctx.workDir, outputs.preindexDir);
  const fgbDir = path.join(ctx.workDir, outputs.fgbDir);
  await fs.promises.mkdir(fgbDir, { recursive: true });
  await fs.promises.mkdir(preindexDir, { recursive: true });
  const fgbSuffix = `---${path.basename(source.name, ".json")}.json`;

  // Stream asset metadata to disk per-batch instead of accumulating in arrays.
  const piWriter = new JsonArrayWriter(path.join(preindexDir, `${source.name}.pi`));
  const registries: { [key: string]: [number, number][] } = {};

  function addFeatures(asset: Asset) {
    const assetRegistries = safeJsonParse<string[]>(asset.meta.registries, `asset ${asset.slug} registries`);
    assetRegistries.forEach((reg: string) => {
      if (asset.meta.location) {
        if (!registries[reg]) {
          registries[reg] = [];
        }
        registries[reg].push(safeJsonParse(asset.meta.location, `asset ${asset.slug} location`));
      }
    });
  }

  let totalProcessed = 0;
  let batchNumber = 0;

  async function runBatch(batch: ArchesExportRecord[]) {
    display.progress("batch-processing", "Processing assets", totalProcessed, totalProcessed + 100);

    const results = await tracer.startActiveSpan("processBatch", { "batch.index": batchNumber, "batch.size": batch.length }, async () => {
      const processed = await Promise.all(batch.map((record) => processRecord(record, stages, runCtx)));
      return processed.filter((a) => a !== null);
    });

    for (const record of batch) {
      try {
        record.asset?.$?.release?.();
      } catch {
        // The resource may already be cleaned up.
      }
    }

    for (const asset of results) {
      if (asset.meta && asset.meta.geometry) addFeatures(asset);
      piWriter.write(asset);
    }

    totalProcessed += batch.length;
    batchNumber++;
  }

  try {
    let batch: ArchesExportRecord[] = [];
    for await (const record of source.records(runCtx)) {
      batch.push(record as ArchesExportRecord);
      if (batch.length >= BATCH_SIZE) {
        await runBatch(batch);
        batch = [];
      }
    }
    if (batch.length > 0) {
      await runBatch(batch);
    }

    display.log(`Processed ${totalProcessed} assets total`);
    const descriptorFailures = warningCounts.get(DESCRIPTOR_FAILED) ?? 0;
    if (descriptorFailures > 0) {
      display.log(`Warning: ${descriptorFailures} resource(s) failed descriptor recomputation`);
    }
    const versionStripped = warningCounts.get(VERSION_SUFFIX_STRIPPED) ?? 0;
    if (versionStripped > 0) {
      display.log(`Warning: stripped version suffix from ${versionStripped} resource name(s) — graph export is missing descriptor_types, so names cannot be recomputed from tiles. Export descriptor_types in the graph JSON to fix this properly.`);
    }

    await piWriter.close();
  } catch (err) {
    await piWriter.abort();
    throw err;
  }

  if (piWriter.count > 0) {
    await Promise.all(
      Object.entries(registries)
        .filter(([, points]) => points.length > 0)
        .map(([registry, points]) => fs.promises.writeFile(path.join(fgbDir, slugify(registry) + fgbSuffix), JSON.stringify(points))),
    );
  }
}
