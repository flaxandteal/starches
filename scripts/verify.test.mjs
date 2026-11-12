// @vitest-environment node
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, brand } from "@starches/contracts/runtime";
import { bundleOptions } from "./verify.mjs";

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
