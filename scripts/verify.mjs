// Reproduces the production build outside Hugo: Hugo's js.Build is esbuild with no type check.
// Sites install these libraries themselves today, so they stay external here.
import { build } from "esbuild";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";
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

/** Raw and gzipped bytes of the files a page loads; each file is gzipped alone, as it is served. */
export function measure(files) {
  const contents = files.map((file) => readFileSync(file));
  return {
    bytes: contents.reduce((sum, content) => sum + content.length, 0),
    gzip: contents.reduce((sum, content) => sum + gzipSync(content, { level: 9 }).length, 0),
  };
}

/** The size table: raw bytes decide OVER, the gzipped column is what visitors download. */
export function sizeTable(rows) {
  const lines = ["entry".padEnd(26) + "bytes".padStart(10) + "gzip".padStart(10) + "budget".padStart(10) + "delta".padStart(10)];
  let over = 0;
  for (const { name, bytes, gzip, budget } of rows) {
    const isOver = budget === undefined || bytes > budget;
    const delta = budget === undefined ? "no budget" : String(bytes - budget);
    lines.push(`${isOver ? "OVER" : "ok  "} ${name.padEnd(21)}${String(bytes).padStart(10)}${String(gzip).padStart(10)}${String(budget ?? "-").padStart(10)}${delta.padStart(10)}`);
    if (isOver) over++;
  }
  return { lines, over };
}

async function main() {
  const budgets = JSON.parse(readFileSync("bench/budgets.json", "utf8"));
  const rows = [];
  let failed = 0;
  for (const name of ENTRIES) {
    try {
      const result = await build({ ...bundleOptions(name), outfile: join(dir, `${name}.js`), minify: true });
      const sizes = measure(Object.keys(result.metafile.outputs));
      rows.push({ name, ...sizes, budget: budgets[name] });
      console.log(`ok   ${name}`);
    } catch {
      console.log(`FAIL ${name}`);
      failed++;
    }
  }

  try {
    const name = "index-components";
    const result = await build({ ...pageComponentsOptions("index", PAGE_COMPONENTS.index), outfile: join(dir, `${name}.js`), minify: true });
    const sizes = measure(Object.keys(result.metafile.outputs));
    rows.push({ name, ...sizes, budget: budgets[name] });
    console.log(`ok   ${name}`);
  } catch {
    console.log("FAIL index-components");
    failed++;
  }

  // Each page as buildUi writes it: every file the page loads, with every component it can use and every add-on switched on.
  try {
    const uiBuild = "packages/ui-build/dist/index.mjs";
    await build({ entryPoints: ["packages/ui-build/src/index.ts"], outfile: uiBuild, bundle: true, platform: "node", format: "esm", conditions: SOURCE, plugins: [bundleWorkspace()], logLevel: "error" });
    const { buildUi, pages } = await import(pathToFileURL(resolve(uiBuild)).href);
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
      const sizes = measure(files);
      rows.push({ name, ...sizes, budget: budgets[name] });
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
    const result = await build({ ...pageComponentsOptions("components", modules), outfile: join(dir, "components.js"), minify: true });
    const sizes = measure(Object.keys(result.metafile.outputs));
    rows.push({ name: "components", ...sizes, budget: budgets.components });
    console.log("ok   components");
  } catch {
    console.log("FAIL components");
    failed++;
  }

  // Hugo minifies production builds, so budgets are minified bytes.
  const table = sizeTable(rows);
  console.log("\n" + table.lines.join("\n"));
  failed += table.over;
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
