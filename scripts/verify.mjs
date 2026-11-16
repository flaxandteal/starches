// Reproduces the production build outside Hugo: Hugo's js.Build is esbuild with no type check.
// Sites install these libraries themselves today, so they stay external here.
import { build } from "esbuild";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readBrand } from "./name-patterns.mjs";

// The pages without a page bundle; the others are measured as buildUi writes them.
const ENTRIES = ["index"];
// Per page type, the component modules its template registers (folder and file stem under the scope).
export const PAGE_COMPONENTS = { map: ["map/map-element", "map/map-features", "components/result-card", "components/result-list", "components/map-popup"], asset: ["components/asset-page", "components/record-tabs", "components/search-trail", "components/result-pager", "components/image-gallery", "components/relations", "components/pdf-export"], index: ["components/image-gallery"] };
// Read from the UI build so there is one list.
const overridesSource = readFileSync("packages/ui-build/src/resolve-overrides.ts", "utf8");
export const SITE_PROVIDED = [...overridesSource.match(/siteProvided\s*=\s*\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

const dir = mkdtempSync(join(tmpdir(), "verify-"));
const paramsStub = join(dir, "params.js");
writeFileSync(paramsStub, "export default {};\n");

// The export condition that resolves a workspace package to its TypeScript source, so nothing is built first.
export const SOURCE = ["source"];

// Bundles the workspace packages and leaves every other package external, for code that runs in Node.
export function bundleWorkspace() {
  const { npmScope } = readBrand(".");
  return {
    name: "bundle-workspace",
    setup(build) {
      build.onResolve({ filter: /^[^./]/ }, ({ path }) => (path.startsWith(`${npmScope}/`) ? undefined : { path, external: true }));
    },
  };
}

// Page code that has moved from assets/ into a package.
const MOVED_ENTRIES = { search: "packages/search/src/search.ts", "map-glue": "packages/search/src/map-glue.ts", asset: "packages/record/src/record-page.ts", "asset-list": "packages/record/src/asset-list-page.ts", "graph-detail": "packages/record/src/graph-page.ts", "relations-entry": "packages/record/src/relations-entry.ts" };

/** The source file of a page entry. */
export const entryFile = (entry) => MOVED_ENTRIES[entry] ?? `assets/${entry}.ts`;

// The esbuild options Hugo's js.Build effectively uses for an entry.
export function bundleOptions(entry) {
  return {
    entryPoints: [entryFile(entry)],
    bundle: true,
    format: "esm",
    alias: { "@params": paramsStub },
    conditions: SOURCE,
    external: SITE_PROVIDED,
    logLevel: "error",
    metafile: true,
    target: "es2022",
  };
}

// Options for the one components bundle of a page, built from a stdin entry listing its modules.
export function pageComponentsOptions(page, modules) {
  const { npmScope } = readBrand(".");
  const contents = modules.map((module) => `import '${npmScope}/${module}';`).join("\n");
  const { entryPoints, ...options } = bundleOptions(page);
  return {
    ...options,
    stdin: { contents, resolveDir: resolve("."), loader: "ts", sourcefile: `${page}-components.ts` },
  };
}

async function main() {
  const budgets = JSON.parse(readFileSync("bench/budgets.json", "utf8"));
  const rows = [];
  let failed = 0;
  const uiBuild = "packages/ui-build/dist/index.mjs";
  await build({ entryPoints: ["packages/ui-build/src/index.ts"], outfile: uiBuild, bundle: true, platform: "node", format: "esm", conditions: SOURCE, plugins: [bundleWorkspace()], logLevel: "error" });
  const { buildUi, pages, minifyCssPlugin } = await import(pathToFileURL(resolve(uiBuild)).href);
  const minifyCss = minifyCssPlugin(resolve("packages"));
  for (const name of ENTRIES) {
    try {
      const result = await build({ ...bundleOptions(name), outfile: join(dir, `${name}.js`), minify: true });
      const bytes = Object.values(result.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0);
      rows.push({ name, bytes, budget: budgets[name] });
      console.log(`ok   ${name}`);
    } catch {
      console.log(`FAIL ${name}`);
      failed++;
    }
  }

  try {
    const name = "index-components";
    const result = await build({ ...pageComponentsOptions("index", PAGE_COMPONENTS.index), outfile: join(dir, `${name}.js`), minify: true, plugins: [minifyCss] });
    const bytes = Object.values(result.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0);
    rows.push({ name, bytes, budget: budgets[name] });
    console.log(`ok   ${name}`);
  } catch {
    console.log("FAIL index-components");
    failed++;
  }

  // Each page as buildUi writes it: every file the page loads, with every component it can use and every add-on switched on.
  try {
    const siteDir = mkdtempSync(join(dir, "site-"));
    writeFileSync(join(siteDir, "site.yaml"), [
      "map:",
      "  basemaps:",
      '    - { id: esri, label: Esri, config: { type: arcgis-vector, url: "https://example.org/style", attribution: Esri } }',
      "relations: { wasmModule: /ros.wasm, indexBaseUrl: /relations/ }",
      "",
    ].join("\n"));
    const components = [...new Set(Object.values(pages).flatMap((page) => page.components))];
    const configNormaliser = `${readBrand(".").npmScope}/hugo-adapter/config`;
    const built = await buildUi({ siteDir, outDir: mkdtempSync(join(dir, "out-")), components, configNormaliser });
    for (const [name, { files }] of Object.entries(built.pages)) {
      const bytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
      rows.push({ name, bytes, budget: budgets[name] });
      console.log(`ok   ${name}`);
    }
  } catch (error) {
    console.log(`FAIL page bundles: ${error.message}`);
    failed++;
  }

  // The default component set, as buildUi bundles it when a site lists none.
  try {
    const list = overridesSource.match(/defaultComponents\s*=\s*\[([^\]]*)\]/)[1];
    const modules = [...list.matchAll(/'([^']+)'/g)].map((m) => `components/${m[1]}`);
    const result = await build({ ...pageComponentsOptions("components", modules), outfile: join(dir, "components.js"), minify: true, plugins: [minifyCss] });
    const bytes = Object.values(result.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0);
    rows.push({ name: "components", bytes, budget: budgets.components });
    console.log("ok   components");
  } catch {
    console.log("FAIL components");
    failed++;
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
