// @vitest-environment node
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SITE_PROVIDED = ["html-to-pdfmake", "@mapbox/mapbox-gl-draw", "swiper", "swiper/*", "@esri/maplibre-arcgis"];

const paramsStub = join(mkdtempSync(join(tmpdir(), "bundle-contents-")), "params.js");
writeFileSync(paramsStub, "export default {};\n");

async function inputsOf(entry) {
  const result = await build({
    entryPoints: [`assets/${entry}.ts`],
    bundle: true,
    format: "esm",
    write: false,
    alias: { "@params": paramsStub },
    external: SITE_PROVIDED,
    logLevel: "error",
    metafile: true,
  });
  return Object.keys(result.metafile.inputs);
}

describe("pages that must not load Alizarin", () => {
  it.each(["search", "map"])("%s bundle", async (entry) => {
    const inputs = await inputsOf(entry);
    expect(inputs).toContain(`assets/${entry}.ts`);
    expect(inputs.filter((path) => path.includes("alizarin"))).toEqual([]);
  }, 60000);
});
