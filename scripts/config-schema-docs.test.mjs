// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderConfigDocs } from "./config-schema-docs.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(join(root, "packages/contracts/schemas/site.schema.json"), "utf8"));
const aliases = JSON.parse(readFileSync(join(root, "adapters/hugo/config/legacy-aliases.json"), "utf8"));

describe("config-schema-docs", () => {
  it("regenerates the committed page exactly", () => {
    const committed = readFileSync(join(root, "documentation/docs/reference-config-schema.md"), "utf8");
    expect(renderConfigDocs(schema, aliases)).toBe(committed);
  });

  it("lists every key of the schema with its default and each legacy alias", () => {
    const page = renderConfigDocs(schema, aliases);
    expect(page).toContain("| `minSearchZoom` | `number` | `10` |");
    expect(page).toContain("| `defaultBasemap` |");
    expect(page).toContain("| `map_config` | `map` |");
    expect(page).toContain("| `{{ product_slug }}_config` | the top level |");
    expect(page).toContain("## `presets`");
    expect(page).toContain("| `permissions` | `object` |");
  });
});
