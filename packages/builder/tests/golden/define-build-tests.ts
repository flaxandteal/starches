import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

import { cli_index } from "../../src/cli/index";
import { etl } from "../../src/etl";
import { FIXTURE_PREBUILD, inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";
import { definitions, fgbFeatures, flatbushIds, listFiles, pagefindRecords } from "./normalise";

const BUSINESS_DATA = ["place-public", "place-private", "person", "person-private"];
const PRIVATE_PERSON_NAME = "Kit Marrowby";
const PUBLIC_PERSON_NAME = "Ada Pellow";

/** The linked-record entries in a record's `__cache`, across its tiles and nodes. */
function cachedLinks(record: any): any[] {
  return Object.values<Record<string, unknown>>(record.__cache ?? {}).flatMap((byNode) => Object.values(byNode));
}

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
          await etl(`prebuild/business_data/${name}.json`, undefined, includePrivate);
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

    function readRecords(): any[] {
      const recordDir = path.join(siteDir, "definitions/business_data");
      return listFiles(recordDir).map((file) => JSON.parse(fs.readFileSync(path.join(recordDir, file), "utf8")));
    }

    function recordFor(records: any[], resourceinstanceid: string): any {
      return records.find((record) => record.resourceinstance?.resourceinstanceid === resourceinstanceid);
    }

    // Intended, as on master: a public node linking to a private record shows that record's name.
    it("caches the private person's name in the public place that points at it", () => {
      const cases = JSON.parse(fs.readFileSync(path.join(FIXTURE_PREBUILD, "../cases.json"), "utf8"));
      const [place] = cases["links-to-private"];
      const [person] = cases["private-person"];
      const records = readRecords();
      expect(cachedLinks(recordFor(records, place.resourceinstanceid))).toEqual([expect.objectContaining({ id: person.resourceinstanceid, title: PRIVATE_PERSON_NAME })]);
      expect(Boolean(recordFor(records, person.resourceinstanceid))).toBe(includePrivate);
    });

    it("caches the public person's name in the place that points at it", () => {
      const cases = JSON.parse(fs.readFileSync(path.join(FIXTURE_PREBUILD, "../cases.json"), "utf8"));
      const [place] = cases["related-resource"];
      const [person] = cases["related-resource-target"];
      expect(cachedLinks(recordFor(readRecords(), place.resourceinstanceid))).toEqual([expect.objectContaining({ id: person.resourceinstanceid, title: PUBLIC_PERSON_NAME })]);
    });
  });
}
