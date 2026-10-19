import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

import { cli_etl, cli_index } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";
import { definitions, fgbFeatures, flatbushIds, pagefindRecords } from "./normalise";

const BUSINESS_DATA = ["place-public", "place-private", "person"];

/**
 * Builds the fixtures and snapshots every output kind. One call per test file: the builder keeps
 * its configuration in module state, so a second build in the same file would reuse the first one's.
 */
export function defineBuildTests(includePrivate: boolean) {
  describe(`builder output over the fixtures (includePrivate: ${includePrivate})`, () => {
    let siteDir: string;

    afterAll(removeWorkDirs);

    beforeAll(async () => {
      const workDir = trackedWorkDir();
      // place-13 has no resourceinstanceid and fails its whole file (see missing-id.test.ts).
      const placePublic = path.join(workDir, "prebuild/business_data/place-public.json");
      const data = JSON.parse(fs.readFileSync(placePublic, "utf8"));
      data.business_data.resources = data.business_data.resources.filter((r: any) => r.resourceinstance.resourceinstanceid);
      fs.writeFileSync(placePublic, JSON.stringify(data));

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
  });
}
