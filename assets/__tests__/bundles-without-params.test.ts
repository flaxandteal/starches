// @vitest-environment node
import { describe, it, expect } from "vitest";
import { build } from "esbuild";
import { SITE_PROVIDED, workspaceAliases } from "../../scripts/verify.mjs";

const ENTRIES = ["asset", "asset-list", "map-page", "graph-detail", "csp-actions", "pagefind-wasm-fallback"];

describe("page bundles", () => {
  it.each(ENTRIES)("%s bundles with plain esbuild and no @params alias", async (name) => {
    const result = await build({
      entryPoints: [`assets/${name}.ts`],
      bundle: true,
      format: "esm",
      write: false,
      alias: workspaceAliases(),
      external: SITE_PROVIDED,
      logLevel: "silent",
    });
    expect(result.outputFiles.length).toBeGreaterThan(0);
  });
});
