import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it, jest } from "@jest/globals";
import { brand } from "@starches/contracts";
import { parseSearch } from "@starches/templates";
import { init } from "../../src/init";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "builder-init-"));

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("init", () => {
  it("scaffolds a search file the config points at, and writes no index templates", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await init(dir);
    log.mockRestore();

    const config = JSON.parse(fs.readFileSync(path.join(dir, "prebuild/prebuild.json"), "utf8"));
    const heritage = config.graphs.HeritageAsset;
    expect(heritage).toEqual({ search: "pages/heritage-asset.search.md" });
    const { file, errors } = parseSearch(fs.readFileSync(path.join(dir, brand.projectFolder, heritage.search), "utf8"));
    expect(errors).toEqual([]);
    expect(file.searchable.map(({ text }) => text)).toEqual(["monument_name, all"]);
    expect(file.card).toEqual([{ line: 7, key: "excerpt", rule: "description, all" }]);
    expect(JSON.stringify(config)).not.toContain("template");

    const files = fs.readdirSync(dir, { recursive: true }).map(String);
    expect(files).toContain(path.join("prebuild", "prebuild.json"));
    expect(files.filter((file) => file.includes("indexTemplates") || file.includes("index-hb"))).toEqual([]);
  });
});
