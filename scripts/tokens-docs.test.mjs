// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadBuildTokens } from "../packages/tokens/scripts/build.mjs";
import { readBrand } from "./name-patterns.mjs";
import { renderTokenDocs } from "./tokens-docs.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { tokens, themes } = (await loadBuildTokens())();
const page = renderTokenDocs(tokens, readBrand(".").cssPrefix, themes);

describe("tokens-docs", () => {
  it("regenerates the committed page exactly", () => {
    expect(page).toBe(readFileSync(join(root, "documentation/docs/reference-tokens.md"), "utf8"));
  });

  it("lists tokens by tier with the prefix as a macro, and shows aliases", () => {
    expect(page).toContain("| `--{{ product_slug }}-card-gap` | `dimension` | `0.5rem` | `space.sm` |");
    expect(page).toContain("## Primitive tokens");
    expect(page).toContain("## Component tokens");
    expect(page).not.toContain(readBrand(".").cssPrefix);
  });

  it("lists every pair's ratio for each theme", () => {
    expect(Object.keys(themes)).toEqual(["default", "fira", "public-sector", "qld"]);
    for (const [name, theme] of Object.entries(themes)) {
      expect(page).toContain(`### ${name} theme`);
      expect(theme.contrast.length).toBeGreaterThan(5);
      for (const pair of theme.contrast) {
        expect(page).toContain(`| \`${pair.foreground}\` | \`${pair.foregroundValue}\` | \`${pair.background}\` | \`${pair.backgroundValue}\` |`);
      }
    }
    expect(page).toContain("| `color.focus.ring` | `#ffdd00` | `color.focus.outline` | `#0b0c0c` |");
  });
});
