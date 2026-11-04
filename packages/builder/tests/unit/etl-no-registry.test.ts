import { afterAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

import { cli_etl } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

describe("etl on a site with no Registry graph", () => {
  afterAll(removeWorkDirs);

  it("writes the records", async () => {
    const workDir = trackedWorkDir();
    const graphsFile = path.join(workDir, "prebuild/graphs.json");
    const graphs = JSON.parse(fs.readFileSync(graphsFile, "utf8"));
    for (const [id, meta] of Object.entries<any>(graphs.models)) {
      if (meta.name === "Registry") delete graphs.models[id];
    }
    fs.writeFileSync(graphsFile, JSON.stringify(graphs));
    fs.rmSync(path.join(workDir, "prebuild/graphs/resource_models/Registry.json"));

    await quietly(() => inDir(workDir, () =>
      cli_etl("prebuild/business_data/place-public.json", "PL_", false, false, false, false, false, false, false, "build_from_prebuild", "docs/static/ros-madair", "out"),
    ));

    const dir = path.join(workDir, "out/definitions/business_data");
    expect(fs.readdirSync(dir).filter((name) => name.startsWith("PL_")).length).toBeGreaterThan(0);
  }, 300000);
});
