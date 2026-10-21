// @vitest-environment node
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, brand } from "../packages/contracts/src/runtime.ts";
import { bundleOptions, workspaceAliases } from "./verify.mjs";

const CORE = `${brand.npmScope}/core`;

describe("bundleOptions", () => {
  it("resolves workspace packages to their source", () => {
    expect(workspaceAliases()[CORE]).toMatch(/packages\/core\/src$/);
  });

  it("bundles the search entry with core's slugify from source", async () => {
    const result = await build({ ...bundleOptions("search"), write: false });
    expect(Object.keys(result.metafile.inputs)).toContain("packages/core/src/slugify.ts");
  }, 60000);

  it("bundles an entry that imports core and contracts runtime", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verify-test-"));
    const entry = join(dir, "probe.ts");
    writeFileSync(entry, `import { CORE_CONTRACTS_VERSION } from '${CORE}';\nconsole.log('probe', CORE_CONTRACTS_VERSION);\n`);
    const result = await build({ ...bundleOptions("search"), entryPoints: [entry], write: false, metafile: false, minify: true });
    expect(result.outputFiles[0].text).toContain(`=${CONTRACTS_VERSION};console.log("probe"`);
  });
});
