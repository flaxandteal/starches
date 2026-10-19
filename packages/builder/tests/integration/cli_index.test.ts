import { describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { brand } from "@starches/contracts";
import { validateOutputs } from "@starches/contracts/node";

import { cli_index } from "../../src/cli/index";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("indexing can be done", () => {
  it("runs for a group of files and writes a valid manifest", async () => {
    const output = path.join(__dirname, "output");
    await cli_index(path.join(__dirname, "definitions"), output, output, false, false, true);

    const manifest = JSON.parse(fs.readFileSync(path.join(output, brand.manifestFile), "utf8"));
    expect((await validateOutputs(output)).errors).toEqual([]);

    const slugs = manifest.registers.map((r: { slug: string }) => r.slug);
    // The fixture has no registers, so these two checks are vacuous here; registries-order.test.ts covers the order.
    expect(slugs).toEqual([...slugs].sort());

    const index = JSON.parse(fs.readFileSync(path.join(output, "fgb/index.json"), "utf8"));
    for (const [slug, regcode] of Object.entries(index)) {
      expect(regcode).toBe(2 ** slugs.indexOf(slug));
    }
  })
})
