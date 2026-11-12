import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

import { cli_etl, cli_index } from "../../src/cli/index";
import { FIXTURE_PREBUILD, inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";
import { definitions, fgbFeatures, flatbushIds, listFiles, pagefindRecords } from "./normalise";

const BUSINESS_DATA = ["place-public", "place-private", "person", "person-private"];
const PRIVATE_PERSON_NAME = "Kit Marrowby";

/**
 * Builds the fixtures and snapshots every output kind. One call per test file: the builder keeps
 * its configuration in module state, so a second build in the same file would reuse the first one's.
 */
export function defineBuildTests(includePrivate: boolean, configure: (workDir: string) => void = () => {}) {
  describe(`builder output over the fixtures (includePrivate: ${includePrivate})`, () => {
    let siteDir: string;

    afterAll(removeWorkDirs);

    beforeAll(async () => {
      const workDir = trackedWorkDir();
      configure(workDir);
      await quietly(() => inDir(workDir, async () => {
        for (const name of BUSINESS_DATA) {
          await cli_etl(`prebuild/business_data/${name}.json`, undefined, includePrivate);
        }
        await cli_index("prebuild", "prebuild/preindex", "docs", includePrivate, false);
      }));
      siteDir = path.join(workDir, "docs");
    }, 300000);

    it("writes the pagefind records", () => {
      const records = pagefindRecords(siteDir);
      expect(records.length).toBeGreaterThan(0);
      expect(records).toMatchSnapshot();
    });

    it("writes the flatgeobuf features", async () => {
      const features = await fgbFeatures(siteDir);
      expect(features["global-assets.fgb"].length).toBeGreaterThan(0);
      expect(features).toMatchSnapshot();
    });

    it("writes the flatbush ids", () => {
      const flatbush = flatbushIds(siteDir);
      expect(flatbush.count).toBeGreaterThan(0);
      expect(flatbush).toMatchSnapshot();
    });

    it("writes the definitions", () => {
      expect(definitions(siteDir)).toMatchSnapshot();
    });

    it(includePrivate ? "publishes the private person" : "keeps the private person out of the public place that points at it", () => {
      const cases = JSON.parse(fs.readFileSync(path.join(FIXTURE_PREBUILD, "../cases.json"), "utf8"));
      const [place] = cases["links-to-private"];
      const [person] = cases["private-person"];
      const recordDir = path.join(siteDir, "definitions/business_data");
      const records = listFiles(recordDir).map((file) => fs.readFileSync(path.join(recordDir, file), "utf8"));
      const placeRecord = records.find((record) => JSON.parse(record).resourceinstance?.resourceinstanceid === place.resourceinstanceid);
      expect(placeRecord).toContain(person.resourceinstanceid);
      expect(placeRecord).not.toContain(PRIVATE_PERSON_NAME);
      const naming = records.filter((record) => record.includes(PRIVATE_PERSON_NAME)).length;
      if (includePrivate) expect(naming).toBeGreaterThan(0);
      else expect(naming).toBe(0);
    });
  });
}
