// Compares vitest bench runs with bench/baseline.json. Timings are ratios to the calibration loop so runner speed cancels out.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CALIBRATION = "calibrate: loop";
const TOLERANCE = 1.1;
const BASELINE_FILE = "bench/baseline.json";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Median across runs of each bench's median ms, as { name: ms }. */
export function medianMs(runs) {
  const samples = {};
  for (const run of runs) {
    for (const file of run.files) {
      for (const group of file.groups) {
        for (const bench of group.benchmarks) {
          (samples[bench.name] ??= []).push(bench.median);
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(samples).map(([name, ms]) => [name, median(ms)]));
}

/** Returns one row per bench and WASM count, each with a verdict of ok, FAIL or new. */
export function compare(runs, wasmCalls, baseline) {
  const ms = medianMs(runs);
  const calibration = ms[CALIBRATION];
  if (!calibration) throw new Error(`no "${CALIBRATION}" bench in the runs`);

  const rows = [];
  for (const [name, value] of Object.entries(ms)) {
    if (name === CALIBRATION) continue;
    const ratio = value / calibration;
    const expected = baseline.ratios?.[name];
    const verdict = expected === undefined ? "new" : ratio > expected * TOLERANCE ? "FAIL" : "ok";
    rows.push({ name, ms: value, ratio, baseline: expected, verdict });
  }
  for (const [name, calls] of Object.entries(wasmCalls)) {
    const expected = baseline.wasmCalls?.[name];
    const verdict = expected === undefined ? "new" : calls > expected ? "FAIL" : "ok";
    rows.push({ name: `${name} (WASM calls)`, calls, baseline: expected, verdict });
  }
  return rows;
}

function printRows(rows) {
  for (const row of rows) {
    const measured = row.calls ?? row.ratio.toFixed(2);
    const ms = row.ms === undefined ? "" : `${row.ms.toFixed(3)} ms`;
    console.log(`${row.verdict.padEnd(5)} ${row.name.padEnd(42)} ${ms.padStart(12)} ${String(measured).padStart(10)} vs ${String(row.baseline ?? "-").padStart(8)}`);
  }
}

// Splits the command line into run files, the optional --wasm file, and the --write flag.
export function parseArgs(args) {
  const wasmIndex = args.indexOf("--wasm");
  const wasmFile = wasmIndex === -1 ? null : args[wasmIndex + 1];
  const runFiles = args.filter((a, i) => !a.startsWith("--") && (wasmIndex === -1 || i !== wasmIndex + 1));
  return { runFiles, wasmFile, write: args.includes("--write") };
}

function main(args) {
  const { runFiles, wasmFile, write } = parseArgs(args);
  if (runFiles.length === 0) {
    console.error("usage: bench-compare.mjs <run.json>... [--wasm <file>] [--write]");
    process.exit(2);
  }

  const runs = runFiles.map((f) => JSON.parse(readFileSync(f, "utf8")));
  const wasmCalls = wasmFile ? JSON.parse(readFileSync(wasmFile, "utf8")) : {};
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
  const rows = compare(runs, wasmCalls, baseline);

  if (write) {
    const ratios = Object.fromEntries(rows.filter((r) => r.ratio !== undefined).map((r) => [r.name, Number(r.ratio.toPrecision(4))]));
    writeFileSync(BASELINE_FILE, JSON.stringify({ ratios, wasmCalls }, null, 2) + "\n");
    console.log(`wrote ${BASELINE_FILE}`);
    return;
  }

  printRows(rows);
  writeFileSync("bench-results.json", JSON.stringify(rows, null, 2) + "\n");
  if (rows.some((r) => r.verdict === "FAIL")) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
