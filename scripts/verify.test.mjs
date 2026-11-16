// @vitest-environment node
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, brand } from "@starches/contracts/runtime";
import { bundleOptions, measure, sizeTable } from "./verify.mjs";

const CORE = `${brand.npmScope}/core`;

describe("bundleOptions", () => {
  it("bundles the search entry with core's slugify from source", async () => {
    const result = await build({ ...bundleOptions("search"), write: false });
    expect(Object.keys(result.metafile.inputs)).toContain("packages/core/src/slugify.ts");
  }, 60000);

  it("bundles an entry that imports core and contracts runtime", async () => {
    const contents = `import { CORE_CONTRACTS_VERSION } from '${CORE}';\nconsole.log('probe', CORE_CONTRACTS_VERSION);\n`;
    const result = await build({ ...bundleOptions("search"), entryPoints: undefined, stdin: { contents, resolveDir: process.cwd() }, write: false, metafile: false, minify: true });
    expect(result.outputFiles[0].text).toContain(`=${CONTRACTS_VERSION};console.log("probe"`);
  });
});

describe("package doors", () => {
  const probe = (specifier) => build({ ...bundleOptions("search"), entryPoints: undefined, stdin: { contents: `import "${specifier}";`, resolveDir: process.cwd() }, write: false, metafile: false });

  it("resolves a door", async () => {
    const result = await probe(CORE);
    expect(result.outputFiles.length).toBe(1);
  });

  it.each(["src/slugify.ts", "slugify.js"])("refuses %s, a file past the door", async (path) => {
    const error = await probe(`${CORE}/${path}`).catch((thrown) => thrown);
    expect(error.errors[0].notes[0].text).toContain(`is not exported by package "${CORE}"`);
  });
});

describe("sizeTable", () => {
  it("shows a gzip column smaller than raw for every row, and fails only on raw growth", async () => {
    const result = await build({ ...bundleOptions("search"), write: false, minify: true, outdir: "out", metafile: true });
    const text = result.outputFiles[0].text;
    const dir = mkdtempSync(join(tmpdir(), "verify-test-"));
    const file = join(dir, "search.js");
    writeFileSync(file, text);
    const sizes = measure([file]);
    const table = sizeTable([{ name: "search", ...sizes, budget: sizes.bytes }, { name: "grown", ...sizes, budget: sizes.bytes - 1 }]);
    expect(table.lines[0]).toContain("gzip");
    expect(sizes.bytes).toBeGreaterThan(0);
    expect(sizes.gzip).toBeGreaterThan(0);
    expect(sizes.gzip).toBeLessThan(sizes.bytes);
    expect(table.lines[1]).toContain(String(sizes.gzip));
    expect(table.over).toBe(1);
  }, 60000);
});
