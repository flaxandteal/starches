import { tracing } from 'alizarin/inline';
// Import CLM to register display serializers for reference datatypes
import '@alizarin/clm';
import '@alizarin/filelist';

// Global summary (accumulates across entire run)
const globalSummaryExporter = new tracing.SummaryExporter();
tracing.addGlobalExporter(globalSummaryExporter.export);

import { WarningCollector } from './warning-collector';
import { recordStages } from './stages/index';
import { JsonArrayWriter, runRecords } from './run-records';
import { ArchesExportSource, openArchesExport, PREBUILD_DIR } from './sources/index';
import { getProgressDisplay, enableProgress } from './progress.ts';

export { JsonArrayWriter };

const sharedValues: Record<string, unknown> = {};

export async function buildPreindex(graphManager: any, resourceFile: string | null, allResourceFiles: string[], resourcePrefix: string | undefined, includePrivate: boolean=false, lazy: boolean=false, minify: boolean=false, siteDir: string='docs') {
  log("Loading for preindex: " + resourceFile);
  if (includePrivate) {
    log("Building for NON-PUBLIC assets");
  }
  log("Starting resource processing...");

  if (!resourceFile) {
    throw Error("Resource file is required for preindexing");
  }

  const source = new ArchesExportSource(graphManager, resourceFile, allResourceFiles, includePrivate, lazy);
  const ctx = {
    outDir: siteDir, workDir: process.cwd(), includePrivate, minify, resourcePrefix, siteDir,
    warn: () => {},
    shared: sharedValues,
  };
  await runRecords(source, recordStages, ctx, { preindexDir: `${PREBUILD_DIR}/preindex`, fgbDir: `${PREBUILD_DIR}/fgb` });
}

async function buildOnePreindex(resourceFile: string, resourcePrefix: string, includePrivate: boolean=false, lazy: boolean=false, minify: boolean=false, warningCollector?: WarningCollector, siteDir: string='docs') {
  const opened = await openArchesExport(resourceFile, warningCollector);
  await buildPreindex(opened.graphManager, opened.resourceFile, opened.resourceFiles, resourcePrefix, includePrivate, lazy, minify, siteDir);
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
