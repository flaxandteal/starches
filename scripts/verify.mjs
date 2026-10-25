// Reproduces the production build outside Hugo: Hugo's js.Build is esbuild with no type check.
// Sites install these libraries themselves today, so they stay external here.
import { build } from "esbuild";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readBrand } from "./name-patterns.mjs";

const ENTRIES = ["asset", "asset-list", "map", "graph-detail", "relations-entry", "csp-actions", "pagefind-wasm-fallback", "index", "search"];
// Per page type, the component modules its template registers (folder and file stem under the scope).
// asset lists record-content too, the opt-in, so its budget covers the largest bundle the template can build.
export const PAGE_COMPONENTS = { map: ["map/map-element", "map/map-features", "components/result-card", "components/result-list", "components/map-popup"], asset: ["components/asset-page", "components/record-content", "components/search-trail", "components/result-pager", "components/image-gallery", "components/relations", "components/pdf-export"], index: ["components/image-gallery"] };
// Read from the UI build so there is one list.
const overridesSource = readFileSync("packages/ui-build/src/resolve-overrides.ts", "utf8");
export const SITE_PROVIDED = [...overridesSource.match(/siteProvided\s*=\s*\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

const dir = mkdtempSync(join(tmpdir(), "verify-"));
const paramsStub = join(dir, "params.js");
writeFileSync(paramsStub, "export default {};\n");

// Scoped folder name -> source dir, so entries bundle packages without building them first.
export function workspaceAliases() {
  const { npmScope } = readBrand(".");
  const aliases = {};
  for (const entry of readdirSync("packages", { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    aliases[`${npmScope}/${entry.name}`] = resolve("packages", entry.name, "src");
  }
  return aliases;
}

// The esbuild options Hugo's js.Build effectively uses for an entry.
export function bundleOptions(entry) {
  return {
    entryPoints: [`assets/${entry}.ts`],
    bundle: true,
    format: "esm",
    alias: { "@params": paramsStub, ...workspaceAliases() },
    external: SITE_PROVIDED,
    logLevel: "error",
    metafile: true,
  };
}

// Options for the one components bundle of a page, built from a stdin entry listing its modules like components-bundle.html does.
export function pageComponentsOptions(page, modules) {
  const { npmScope } = readBrand(".");
  const contents = modules.map((module) => `import '${npmScope}/${module}.ts';`).join("\n");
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

  for (const [page, modules] of Object.entries(PAGE_COMPONENTS)) {
    const name = `${page}-components`;
    try {
      const result = await build({ ...pageComponentsOptions(page, modules), outfile: join(dir, `${name}.js`), minify: true });
      const bytes = Object.values(result.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0);
      rows.push({ name, bytes, budget: budgets[name] });
      console.log(`ok   ${name}`);
    } catch {
      console.log(`FAIL ${name}`);
      failed++;
    }
  }

  // The default component set, as buildUi bundles it when a site lists none.
  try {
    const list = overridesSource.match(/defaultComponents\s*=\s*\[([^\]]*)\]/)[1];
    const modules = [...list.matchAll(/'([^']+)'/g)].map((m) => `components/${m[1]}`);
    const result = await build({ ...pageComponentsOptions("components", modules), outfile: join(dir, "components.js"), minify: true, target: "es2022" });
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
