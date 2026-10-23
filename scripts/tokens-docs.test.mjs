// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadBuildTokens } from "../packages/tokens/scripts/build.mjs";
import { readBrand } from "./name-patterns.mjs";
import { renderTokenDocs } from "./tokens-docs.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { tokens } = (await loadBuildTokens())();
const page = renderTokenDocs(tokens, readBrand(".").cssPrefix);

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
});
