import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import fs from "fs";
import path from "path";

import { cli_index } from "../../src/cli/index";
import { etl } from "../../src/etl";
import { inDir, moveToSiteYaml, removeWorkDirs, trackedWorkDir } from "./helpers";
import { pagefindRecordsWithMeta } from "./normalise";

const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";
const BUSINESS_DATA = ["place-public", "place-private", "person"];

describe("search text with conditional permissions", () => {
  let records: any[];
  const warnings: string[] = [];

  afterAll(removeWorkDirs);

  beforeAll(async () => {
    const workDir = trackedWorkDir();
    // Permissions and graphs come from site.yaml here; the other golden builds read the legacy prebuild JSON.
    moveToSiteYaml(workDir, (config) => {
      // 5 characters with warnOnly keeps the whole text and makes every entry over 10x.
      config.graphs.Place = {
        fields: { names: "name_value, all", description: "description, all" },
        text: { index: ["names", "description"], characters: 5, warnOnly: true },
      };
    });
    fs.rmSync(path.join(workDir, "prebuild/business_data/place-missing-id.json"));
    const spies = (["log", "info"] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => {}));
    const warn = jest.spyOn(console, "warn").mockImplementation((message) => { warnings.push(String(message)); });
    try {
      await inDir(workDir, async () => {
        for (const name of BUSINESS_DATA) {
          await etl(`prebuild/business_data/${name}.json`, undefined, false);
        }
        await cli_index("prebuild", "prebuild/preindex", "docs", false, false);
      });
    } finally {
      [...spies, warn].forEach((spy) => spy.mockRestore());
    }
    records = pagefindRecordsWithMeta(path.join(workDir, "docs")).filter((r) => r.meta.graphid === PLACE_ID);
  }, 300000);

  it("keeps the permitted Summary text and drops the withheld History text", () => {
    const contents = records.map((r) => r.content);
    expect(contents.length).toBeGreaterThan(0);
    expect(contents.filter((c) => c.includes("recorded for")).length).toBeGreaterThan(0);
    expect(contents.filter((c) => c.includes("rebuilt after the flood")).length).toBe(0);
  });

  it("warns naming the index entry that is over 10x characters", () => {
    expect(warnings.filter((w) => w.includes('text.index entry "description"') && w.includes("over 10x the 5")).length).toBeGreaterThan(0);
  });

  it("reads site.yaml with no legacy warnings", () => {
    expect(warnings.filter((w) => w.includes("deprecated"))).toEqual([]);
  });
});
