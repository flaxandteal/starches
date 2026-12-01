import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { brand } from "@starches/contracts";
import { validateOutputs } from "@starches/contracts/node";

import { cli_index } from "../../src/cli/index";
import { etl } from "../../src/etl";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";
const BUSINESS_DATA = ["place-public", "place-private", "person"];

describe("builder output with a page template", () => {
  let siteDir: string;

  afterAll(removeWorkDirs);

  beforeAll(async () => {
    const workDir = trackedWorkDir();
    const pagesDir = path.join(workDir, brand.projectFolder, "pages");
    fs.mkdirSync(pagesDir, { recursive: true });
    fs.copyFileSync(path.join(here, "pages/place.md"), path.join(pagesDir, "place.md"));
    await quietly(() => inDir(workDir, async () => {
      for (const name of BUSINESS_DATA) {
        await etl(`prebuild/business_data/${name}.json`, undefined, false);
      }
      await cli_index("prebuild", "prebuild/preindex", "docs", false, false);
    }));
    siteDir = path.join(workDir, "docs");
  }, 300000);

  it("writes the Place plan", () => {
    const plan = JSON.parse(fs.readFileSync(path.join(siteDir, "page-plans", `${PLACE_ID}.json`), "utf8"));
    expect(plan.sections.length).toBeGreaterThan(0);
    expect(plan).toMatchSnapshot();
  });

  it("lists the plan in the manifest", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(siteDir, brand.manifestFile), "utf8"));
    expect(Object.keys(manifest.models).filter((id) => manifest.models[id].pagePlan)).toEqual([PLACE_ID]);
    expect({ pagePlans: manifest.outputs.pagePlans, models: manifest.models }).toMatchSnapshot();
  });

  it("passes validateOutputs", async () => {
    expect((await validateOutputs(siteDir)).errors).toEqual([]);
  });
});
