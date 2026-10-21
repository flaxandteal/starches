import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Provided by the site's build, not by this package, until they become plugins (tasks 050-054).
const SITE_PROVIDED = ["html-to-pdfmake", "@mapbox/mapbox-gl-draw", "swiper", "@esri/maplibre-arcgis"];

// Imported by assets/ but declared nowhere. This list may only shrink.
const KNOWN_UNDECLARED = {
  "@turf/boolean-point-in-polygon": "assets/search.ts reaches it only through another package's dependencies",
  pdfmake: "assets/pdf-make.ts and a dynamic import in the asset page; pdf export is the plugin work in task 052",
  "@params": "Hugo's js.Build alias for the site's params, not an npm package",
};

const ROOT = process.cwd();
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const declared = new Set([...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies)]);
for (const dir of readdirSync(join(ROOT, "packages")).filter((d) => existsSync(join(ROOT, "packages", d, "package.json")))) {
  declared.add(JSON.parse(readFileSync(join(ROOT, "packages", dir, "package.json"), "utf8")).name);
}

const IMPORT = /(?:^|[\s;])(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']|import\(\s*["']([^"']+)["']/g;

function packageName(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

function runtimeImports() {
  const found = new Map();
  for (const file of readdirSync(join(ROOT, "assets")).filter((f) => f.endsWith(".ts"))) {
    const source = readFileSync(join(ROOT, "assets", file), "utf8");
    for (const match of source.matchAll(IMPORT)) {
      const specifier = match[1] ?? match[2];
      const name = packageName(specifier);
      const isLocal = specifier.startsWith(".") || specifier.startsWith("node:") || existsSync(join(ROOT, "assets", `${name}.ts`));
      if (!isLocal) found.set(name, file);
    }
  }
  return found;
}

describe("root package imports", () => {
  const imports = runtimeImports();

  it("finds the runtime imports of assets/", () => {
    expect(imports.has("maplibre-gl")).toBe(true);
    expect(imports.has("marked")).toBe(true);
    expect(imports.has("map-tools")).toBe(false);
  });

  it("declares every package assets/ imports at runtime", () => {
    const undeclared = [...imports]
      .filter(([name]) => !declared.has(name) && !SITE_PROVIDED.includes(name) && !(name in KNOWN_UNDECLARED))
      .map(([name, file]) => `${name} (${file})`);
    expect(undeclared).toEqual([]);
  });

  it("keeps the known-undeclared list to packages still imported", () => {
    const stale = Object.keys(KNOWN_UNDECLARED).filter((name) => !imports.has(name) || declared.has(name));
    expect(stale).toEqual([]);
  });
});
