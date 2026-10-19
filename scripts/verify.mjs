// Reproduces the production build outside Hugo: Hugo's js.Build is esbuild with no type check.
// Sites install these libraries themselves today, so they stay external here.
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENTRIES = ["asset", "asset-list", "map", "graph-detail", "csp-actions", "pagefind-wasm-fallback", "index"];
const SITE_PROVIDED = ["html-to-pdfmake", "@mapbox/mapbox-gl-draw", "swiper", "swiper/*", "@esri/maplibre-arcgis"];

const dir = mkdtempSync(join(tmpdir(), "verify-"));
const paramsStub = join(dir, "params.js");
writeFileSync(paramsStub, "export default {};\n");

let failed = 0;
for (const name of ENTRIES) {
  try {
    await build({
      entryPoints: [`assets/${name}.ts`],
      bundle: true,
      format: "esm",
      outfile: join(dir, `${name}.js`),
      alias: { "@params": paramsStub },
      external: SITE_PROVIDED,
      logLevel: "error",
    });
    console.log(`ok   ${name}`);
  } catch {
    console.log(`FAIL ${name}`);
    failed++;
  }
}
process.exit(failed ? 1 : 0);
