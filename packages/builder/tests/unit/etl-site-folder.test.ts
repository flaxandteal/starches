import { afterAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

import { etl } from "../../src/etl";
import { cli_index } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

describe("etl --site", () => {
  afterAll(removeWorkDirs);

  it("writes business data under the given folder, and index reads it from there", async () => {
    const workDir = trackedWorkDir();
    await quietly(() => inDir(workDir, async () => {
      await etl("prebuild/business_data/place-public.json", "PL_", false, false, false, false, false, false, false, "build_from_prebuild", "docs/static/ros-madair", "out");
      await cli_index("prebuild", "prebuild/preindex", "out", false, false);
    }));

    const dir = path.join(workDir, "out/definitions/business_data");
    expect(fs.readdirSync(dir).filter((name) => name.startsWith("PL_")).length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(workDir, "docs"))).toBe(false);

    // index only lists a resource it found under its own --site folder
    const indexFile = fs.readdirSync(dir).find((name) => name.startsWith("_"))!;
    const listed = JSON.parse(fs.readFileSync(path.join(dir, indexFile), "utf8")).business_data.resources;
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every((r: any) => r.resourceinstance.descriptors.slug.startsWith("PL_"))).toBe(true);
  }, 300000);
});
