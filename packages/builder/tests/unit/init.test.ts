import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it, jest } from "@jest/globals";
import { brand } from "@starches/contracts";
import { readSiteFile } from "@starches/contracts/node";
import { parseSearch } from "@starches/templates";
import { init } from "../../src/init";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "builder-init-"));

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("init", () => {
  it("writes a site.yaml that passes the site schema, a search file it points at, and no prebuild JSON, index templates or static folder", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await init(dir);
    const printed = log.mock.calls.map((call) => call.join(" ")).join("\n");
    log.mockRestore();
    expect(printed).toContain("Initialization complete!");
    expect(printed).not.toContain("Next steps");

    const { config, files: read, warnings } = readSiteFile(dir);
    expect(read).toEqual([path.join(dir, "site.yaml")]);
    expect(warnings).toEqual([]);
    expect(config.permissions.ExampleModel.geometry).toBe(true);
    expect(config.models["example-graph-id"].name).toBe("Example Model");
    const heritage = config.graphs.HeritageAsset;
    expect(heritage).toEqual({ search: "pages/heritage-asset.search.md" });
    const { file, errors } = parseSearch(fs.readFileSync(path.join(dir, brand.projectFolder, heritage.search), "utf8"));
    expect(errors).toEqual([]);
    expect(file.searchable.map(({ text }) => text)).toEqual(["monument_name, all"]);
    expect(file.card).toEqual([{ line: 7, key: "excerpt", rule: "description, all" }]);
    expect(JSON.stringify(config)).not.toContain("template");

    const files = fs.readdirSync(dir, { recursive: true }).map(String);
    expect(files).toContain("site.yaml");
    expect(files.filter((file) => file.startsWith("prebuild") && file.endsWith(".json"))).toEqual([]);
    expect(files.filter((file) => file.includes("indexTemplates") || file.includes("index-hb"))).toEqual([]);
    expect(files.filter((file) => file.startsWith("static"))).toEqual([]);
  });
});
