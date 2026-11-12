// @vitest-environment node
import { describe, it, expect } from "vitest";
import { build } from "esbuild";
import { SITE_PROVIDED, SOURCE } from "../../scripts/verify.mjs";

const ENTRIES = ["packages/record/src/record-page.ts", "assets/asset-list.ts", "packages/search/src/map-page.ts", "assets/graph-detail.ts", "packages/core/src/page/csp-actions.ts", "packages/pagefind/src/page/wasm-fallback.ts"];

describe("page bundles", () => {
  it.each(ENTRIES)("%s bundles with plain esbuild and no @params alias", async (name) => {
    const result = await build({
      entryPoints: [name],
      bundle: true,
      format: "esm",
      write: false,
      conditions: SOURCE,
      external: SITE_PROVIDED,
      logLevel: "silent",
    });
    expect(result.outputFiles.length).toBeGreaterThan(0);
  });
});
