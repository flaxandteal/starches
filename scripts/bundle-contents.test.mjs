// @vitest-environment node
import { build } from "esbuild";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildUi } from "@starches/ui-build";
import { PAGE_COMPONENTS, bundleOptions, entryFile, pageComponentsOptions } from "./verify.mjs";

// The files that put code in the bundle: a door parses its whole package, but tree-shaking drops what the entry does not use.
async function inputsOf(entry) {
  const result = await build({ ...bundleOptions(entry), write: false });
  const [output] = Object.values(result.metafile.outputs);
  return Object.entries(output.inputs).filter(([, { bytesInOutput }]) => bytesInOutput > 0).map(([path]) => path);
}

// How many copies of Lit a page's bundles carry between them; the page-components cases expect 1.
export function litCopies(bundles) {
  return bundles.flatMap((inputs) => inputs).filter((path) => path.endsWith("node_modules/lit-html/lit-html.js")).length;
}

describe("pages that must not load Alizarin", () => {
  it.each(["search", "map-glue"])("%s bundle", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(entryFile(entry));
    expect(inputs.filter((path) => path.includes("alizarin"))).toEqual([]);
  }, 60000);
});

describe("Node-only output validation", () => {
  it("no page bundle includes it or ajv", async () => {
    for (const entry of ["asset", "asset-list", "map-glue", "search"]) {
      const inputs = await inputsOf(entry);
      expect(inputs).toContain(entryFile(entry));
      expect(inputs.filter((path) => path.includes("validate-outputs.ts") || path.includes("node_modules/ajv/"))).toEqual([]);
    }
  }, 120000);
});

describe("the relations engine package", () => {
  const inPackage = (path) => path.includes("packages/ros-madair");

  it.each(["search", "map-glue", "asset", "graph-detail"])("%s bundle does not include it", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(entryFile(entry));
    expect(inputs.filter(inPackage)).toEqual([]);
  }, 60000);

  it("the relations bundle includes it", async () => {
    const inputs = await inputsOf("relations-entry");
    expect(inputs.filter(inPackage).length).toBeGreaterThan(0);
  }, 60000);
});

describe("the map libraries", () => {
  it("the record page includes neither MapLibre nor Pagefind, its full view included", async () => {
    const result = await build({ ...bundleOptions("asset"), splitting: true, outdir: "out", write: false });
    const inputs = Object.values(result.metafile.outputs).flatMap((output) => Object.keys(output.inputs));
    expect(inputs).toContain("packages/record/src/debug-view.ts");
    expect(inputs.filter((path) => /node_modules\/maplibre-gl|packages\/map\/|packages\/pagefind\/|@pagefind/.test(path))).toEqual([]);
  }, 60000);

  it("the search bundle includes none of them", async () => {
    const inputs = await inputsOf("search");
    expect(inputs).toContain(entryFile("search"));
    const mapLibraries = ["node_modules/flatbush", "node_modules/flatgeobuf", "node_modules/@turf"];
    expect(inputs.filter((path) => mapLibraries.some((library) => path.includes(library)))).toEqual([]);
  }, 60000);

  it("the map bundle includes the polygon filter", async () => {
    const inputs = await inputsOf("map-glue");
    expect(inputs.filter((path) => path.includes("node_modules/@turf")).length).toBeGreaterThan(0);
  }, 60000);
});

describe("the Node-only indexers", () => {
  it("no page bundle includes them", async () => {
    for (const entry of ["asset", "asset-list", "map-glue", "search"]) {
      const inputs = await inputsOf(entry);
      expect(inputs).toContain(entryFile(entry));
      expect(inputs.filter((path) => path.includes("/indexer/"))).toEqual([]);
    }
  }, 120000);
});

describe("a page's components bundle", () => {
  it("carries one copy of Lit for several components", async () => {
    const result = await build({ ...pageComponentsOptions("test", ["components/result-card", "components/notice"]), write: false });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.includes("/result-card/result-card.ts"))).toHaveLength(1);
    expect(litCopies([inputs])).toBe(1);
  }, 60000);
});

describe("the map page", () => {
  it.each(["map-glue", "search"])("the %s bundle holds no Lit", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(entryFile(entry));
    expect(inputs.filter((path) => /node_modules\/(lit|lit-html|lit-element|@lit\/reactive-element)\//.test(path))).toEqual([]);
  }, 60000);

  it("its bundles hold one copy of Lit, in the components bundle with the map element", async () => {
    const result = await build({ ...pageComponentsOptions("map", PAGE_COMPONENTS.map), write: false });
    const components = Object.keys(result.metafile.inputs);
    expect(components).toContain("packages/map/src/element/map-element.ts");
    const pages = await Promise.all(["map-glue", "search"].map(inputsOf));
    expect(litCopies([components, ...pages])).toBe(1);
  }, 60000);

  it("site plugins that import MapLibre share the map element's one copy", async () => {
    const options = pageComponentsOptions("map", PAGE_COMPONENTS.map);
    const plugins = ["centre-marker", "throws-on-load"].map((name) => `import("./packages/map/test/fixtures/plugin-site/map/${name}.ts").catch(() => {});`);
    const result = await build({ ...options, stdin: { ...options.stdin, contents: [options.stdin.contents, ...plugins].join("\n") }, write: false });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("packages/map/test/fixtures/plugin-site/map/throws-on-load.ts");
    expect(inputs.filter((path) => path.endsWith("node_modules/maplibre-gl/dist/maplibre-gl.js"))).toHaveLength(1);
  }, 60000);

  it("the search bundle renders cards through the result list, not a result template", async () => {
    const result = await build({ ...bundleOptions("search"), write: false });
    const text = result.outputFiles?.map((f) => f.text).join("") ?? "";
    expect(text).toContain("-result-list");
    expect(text).not.toContain("result-card-template");
  }, 60000);
});

// The record page renders with Lit, sharing the components' copy in buildUi (checked in "each page loads one copy of Lit").
describe("the asset page", () => {
  it.each(["relations-entry"])("the %s bundle holds no Lit", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(entryFile(entry));
    expect(inputs.filter((path) => /node_modules\/(lit|lit-html|lit-element|@lit\/reactive-element|@lit\/task)\//.test(path))).toEqual([]);
    expect(inputs.filter((path) => path.includes("components/src/components/record/relations/relations.ts"))).toEqual([]);
  }, 60000);

  it("its bundles hold one copy of Lit, in the components bundle with the asset-page and relations elements", async () => {
    const result = await build({ ...pageComponentsOptions("asset", PAGE_COMPONENTS.asset), write: false });
    const components = Object.keys(result.metafile.inputs);
    expect(components).toContain("packages/components/src/components/record/asset-page/asset-page.ts");
    expect(components).toContain("packages/components/src/components/record/relations/relations.ts");
    const pages = await Promise.all(["relations-entry"].map(inputsOf));
    expect(litCopies([components, ...pages])).toBe(1);
  }, 60000);
});

describe("the image gallery", () => {
  const inController = (path) => path.includes("packages/components/src/controllers/swiper.ts");

  it.each(["asset", "index"])("the %s bundle does not include it", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(entryFile(entry));
    expect(inputs.filter(inController)).toEqual([]);
  }, 60000);

  it.each(["asset", "index"])("the %s components bundle includes it once", async (page) => {
    const result = await build({ ...pageComponentsOptions(page, PAGE_COMPONENTS[page]), write: false });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter(inController)).toHaveLength(1);
    expect(litCopies([inputs])).toBe(1);
  }, 60000);
});

describe("the default components bundle", () => {
  it("holds neither the relations element nor @lit/task", async () => {
    const source = readFileSync("packages/ui-build/src/resolve-overrides.ts", "utf8");
    const list = source.match(/defaultComponents\s*=\s*\[([^\]]*)\]/)[1];
    const modules = [...list.matchAll(/'([^']+)'/g)].map((m) => `components/${m[1]}`);
    const result = await build({ ...pageComponentsOptions("components", modules), write: false });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.filter((path) => path.includes("/result-card/result-card.ts"))).toHaveLength(1);
    expect(inputs.filter((path) => path.includes("components/src/components/record/relations/relations.ts") || path.includes("node_modules/@lit/task/"))).toEqual([]);
  }, 60000);
});

describe("the PDF export", () => {
  it("the asset bundle holds none of the PDF code", async () => {
    const result = await build({ ...bundleOptions("asset"), write: false });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain(entryFile("asset"));
    expect(inputs.filter((path) => path.includes("pdf-document"))).toEqual([]);
    const text = result.outputFiles?.map((f) => f.text).join("") ?? "";
    expect(text).not.toContain("html-to-pdfmake");
  }, 60000);

  it("the asset components bundle holds it, with html-to-pdfmake left to the site", async () => {
    const result = await build({ ...pageComponentsOptions("asset", PAGE_COMPONENTS.asset), write: false });
    expect(Object.keys(result.metafile.inputs)).toContain("packages/components/src/components/export/pdf-document/pdf-document.ts");
    const text = result.outputFiles?.map((f) => f.text).join("") ?? "";
    expect(text).toContain("html-to-pdfmake");
  }, 60000);

  it("the default components bundle holds neither the PDF code nor html-to-pdfmake", async () => {
    const source = readFileSync("packages/ui-build/src/resolve-overrides.ts", "utf8");
    const list = source.match(/defaultComponents\s*=\s*\[([^\]]*)\]/)[1];
    const modules = [...list.matchAll(/'([^']+)'/g)].map((m) => `components/${m[1]}`);
    const result = await build({ ...pageComponentsOptions("components", modules), write: false });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs).toContain("packages/components/src/components/record/asset-page/asset-page.ts");
    expect(inputs.filter((path) => path.includes("pdf-document"))).toEqual([]);
    const text = result.outputFiles?.map((f) => f.text).join("") ?? "";
    expect(text).not.toContain("html-to-pdfmake");
  }, 60000);
});

describe("the page bundles buildUi writes", () => {
  const text = (files) => files.map((file) => readFileSync(file, "utf8")).join("\n");
  // Lit registers its version once per copy it evaluates.
  const litVersions = (files) => text(files).split("litHtmlVersions").length - 1;

  it("a site with no optional feature gets no draw or ArcGIS code, and only the asset page, whose template places the gallery and PDF export, gets their libraries", async () => {
    const siteDir = mkdtempSync(join(tmpdir(), "page-bundles-"));
    writeFileSync(join(siteDir, "site.yaml"), "map:\n  features: {}\n");
    const { pages } = await buildUi({ siteDir, outDir: mkdtempSync(join(tmpdir(), "page-bundles-out-")) });
    const others = text([...pages.map.files, ...pages["asset-list"].files, ...pages["graph-detail"].files]);
    expect(others).toContain('"result-list"');
    for (const library of ["html-to-pdfmake", "mapbox-gl-draw", "swiper", "maplibre-arcgis"]) expect(others).not.toContain(library);
    const asset = text(pages.asset.files);
    expect(asset).toContain("swiper");
    expect(asset).toContain("html-to-pdfmake");
    for (const library of ["mapbox-gl-draw", "maplibre-arcgis"]) expect(asset).not.toContain(library);
  }, 60000);

  it("no page shares the site instance through a global", async () => {
    const { pages } = await buildUi({ siteDir: mkdtempSync(join(tmpdir(), "page-bundles-")), outDir: mkdtempSync(join(tmpdir(), "page-bundles-out-")) });
    const all = text([...new Set(Object.values(pages).flatMap((page) => page.files))]);
    expect(all).toContain('"result-list"');
    expect(all).not.toMatch(/Symbol\.for\([^)]*:instance/);
    const source = ["packages/core/src/create-instance.ts", "packages/components/src/context/instance.ts"].map((file) => readFileSync(file, "utf8")).join("\n");
    expect(source).toContain("createContext");
    expect(source).not.toContain(":instance");
  }, 60000);

  it("each page loads one copy of Lit, and the asset list, which renders none, no copy", async () => {
    const siteDir = mkdtempSync(join(tmpdir(), "page-bundles-"));
    const { pages } = await buildUi({ siteDir, outDir: mkdtempSync(join(tmpdir(), "page-bundles-out-")) });
    expect(litVersions(pages.map.files)).toBe(1);
    expect(litVersions(pages.asset.files)).toBe(1);
    expect(litVersions(pages["graph-detail"].files)).toBe(1);
    expect(litVersions(pages["asset-list"].files)).toBe(0);
  }, 60000);
});
