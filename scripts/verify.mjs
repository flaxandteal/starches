// Reproduces the production build outside Hugo: Hugo's js.Build is esbuild with no type check.
// Sites install these libraries themselves today, so they stay external here.
import { build } from "esbuild";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENTRIES = ["asset", "asset-list", "map", "graph-detail", "csp-actions", "pagefind-wasm-fallback", "index", "search"];
const SITE_PROVIDED = ["html-to-pdfmake", "@mapbox/mapbox-gl-draw", "swiper", "swiper/*", "@esri/maplibre-arcgis"];

const dir = mkdtempSync(join(tmpdir(), "verify-"));
const paramsStub = join(dir, "params.js");
writeFileSync(paramsStub, "export default {};\n");

const budgets = JSON.parse(readFileSync("bench/budgets.json", "utf8"));
const rows = [];
let failed = 0;
for (const name of ENTRIES) {
  try {
    const result = await build({
      entryPoints: [`assets/${name}.ts`],
      bundle: true,
      format: "esm",
      outfile: join(dir, `${name}.js`),
      alias: { "@params": paramsStub },
      external: SITE_PROVIDED,
      logLevel: "error",
      metafile: true,
      minify: true,
    });
    const bytes = Object.values(result.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0);
    rows.push({ name, bytes, budget: budgets[name] });
    console.log(`ok   ${name}`);
  } catch {
    console.log(`FAIL ${name}`);
    failed++;
  }
}

// Hugo minifies production builds, so budgets are minified bytes.
console.log("\nentry".padEnd(26) + "bytes".padStart(10) + "budget".padStart(10) + "delta".padStart(10));
for (const { name, bytes, budget } of rows) {
  const over = budget === undefined || bytes > budget;
  const delta = budget === undefined ? "no budget" : String(bytes - budget);
  console.log(`${over ? "OVER" : "ok  "} ${name.padEnd(21)}${String(bytes).padStart(10)}${String(budget ?? "-").padStart(10)}${delta.padStart(10)}`);
  if (over) failed++;
}
process.exit(failed ? 1 : 0);
