import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";
import { brand } from "@starches/contracts";

import { compilePagePlans } from "../../src/page-plans";

const require = createRequire(import.meta.url);
const scope = require("../../package.json").name.split("/")[0];
const fixtures = path.dirname(require.resolve(`${scope}/fixtures/package.json`));
const place = JSON.parse(fs.readFileSync(path.join(fixtures, "data/prebuild/graphs/resource_models/Place.json"), "utf8"));
const PLACE_ID = place.graph[0].graphid;

const TEMPLATE = "---\nmodel: Place\n---\n## Overview\n### Address\n- Street: street\n";

describe("compilePagePlans", () => {
  let siteDir: string;
  let outputDir: string;
  const pages = () => path.join(siteDir, brand.projectFolder, "pages");
  const compile = () => compilePagePlans({ graphs: [place], outputDir, siteDir });

  beforeEach(() => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "page-plans-"));
    outputDir = path.join(siteDir, "docs");
  });
  afterEach(() => fs.rmSync(siteDir, { recursive: true, force: true }));

  function writePage(name: string, text: string) {
    fs.mkdirSync(pages(), { recursive: true });
    fs.writeFileSync(path.join(pages(), name), text);
  }

  it("writes one plan per model with a template", async () => {
    writePage("place.md", TEMPLATE);
    const { written } = await compile();
    expect(written).toEqual([PLACE_ID]);
    const plan = JSON.parse(fs.readFileSync(path.join(outputDir, "page-plans", `${PLACE_ID}.json`), "utf8"));
    expect(plan.sections[0].blocks[0].items[0].rule.field.path).toBe("addresses.street");
  });

  it("reads the templates from the folder site config names in pages", async () => {
    fs.mkdirSync(path.join(siteDir, "templates"));
    fs.writeFileSync(path.join(siteDir, "templates", "place.md"), TEMPLATE);
    const { written } = await compilePagePlans({ graphs: [place], outputDir, siteDir, pages: "templates" });
    expect(written).toEqual([PLACE_ID]);
  });

  it("no pages folder writes nothing and warns, naming each model", async () => {
    const { written, warnings } = await compile();
    expect(written).toEqual([]);
    expect(warnings).toEqual([expect.stringMatching(/^Place: no page template at .*place\.md, so its asset pages show only the title and a notice$/)]);
    expect(fs.existsSync(path.join(outputDir, "page-plans"))).toBe(false);
  });

  it("does not warn for a model whose graph id another graph file gave a page", async () => {
    const renamed = JSON.parse(JSON.stringify(place));
    renamed.graph[0].slug = "other_place";
    writePage("place.md", TEMPLATE);
    const { written, warnings } = await compilePagePlans({ graphs: [renamed, place], outputDir, siteDir });
    expect(written).toEqual([PLACE_ID]);
    expect(warnings).toEqual([]);
  });

  it("an unknown alias fails with file and line", async () => {
    writePage("place.md", TEMPLATE.replace("street", "stret"));
    await expect(compile()).rejects.toThrow(/place\.md:6: .*stret/);
    expect(fs.existsSync(path.join(outputDir, "page-plans"))).toBe(false);
  });

  it("an .html page skips the .md", async () => {
    writePage("place.md", TEMPLATE.replace("street", "stret"));
    writePage("place.html", "<main></main>");
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await compile()).toEqual({ written: [], warnings: [] });
      expect(log).toHaveBeenCalledWith(expect.stringContaining("place.html takes precedence"));
    } finally {
      log.mockRestore();
    }
  });

  it("a handler that is not built in warns once, naming it", async () => {
    writePage("place.md", TEMPLATE + "- Suburb: suburb, as tidy\n- Postcode: postcode, as tidy\n");
    const { written, warnings } = await compile();
    expect(written).toEqual([PLACE_ID]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/place\.md:7: "as tidy" .*format:tidy/);
  });

  it("warnings are returned, not thrown", async () => {
    const warned = JSON.parse(JSON.stringify(place));
    warned.graph[0].nodes.push({ ...warned.graph[0].nodes.find((n: any) => n.alias === "suburb"), nodeid: "dup-suburb" });
    writePage("place.md", TEMPLATE);
    const { written, warnings } = await compilePagePlans({ graphs: [warned], outputDir, siteDir });
    expect(written).toEqual([PLACE_ID]);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0]).toMatch(/place\.md/);
  });
});
