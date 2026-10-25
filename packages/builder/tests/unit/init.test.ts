import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it, jest } from "@jest/globals";
import { init } from "../../src/init";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "builder-init-"));

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("init", () => {
  it("scaffolds text.index and card, and writes no index templates", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    await init(dir);
    log.mockRestore();

    const config = JSON.parse(fs.readFileSync(path.join(dir, "prebuild/prebuild.json"), "utf8"));
    const heritage = config.graphs.HeritageAsset;
    expect(heritage.text.index).toEqual(["names"]);
    expect(heritage.card).toEqual(["excerpt"]);
    expect(Object.keys(heritage.fields)).toEqual(expect.arrayContaining(heritage.text.index.concat(heritage.card)));
    expect(JSON.stringify(config)).not.toContain("template");

    const files = fs.readdirSync(dir, { recursive: true }).map(String);
    expect(files).toContain(path.join("prebuild", "prebuild.json"));
    expect(files.filter((file) => file.includes("indexTemplates") || file.includes("index-hb"))).toEqual([]);
  });
});
