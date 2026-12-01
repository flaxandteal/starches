import { afterAll, describe, expect, it } from "@jest/globals";

import { etl } from "../../src/etl";
import { cli_index } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

describe("index with only private records", () => {
  afterAll(removeWorkDirs);

  it("stops and says to build with --include-private", async () => {
    const workDir = trackedWorkDir();
    await quietly(() => inDir(workDir, async () => {
      await etl("prebuild/business_data/place-private.json", undefined, false);
      await expect(cli_index("prebuild", "prebuild/preindex", "out", false, false)).rejects.toThrow(
        /No public records to index; if the records are private, build with --include-private/,
      );
    }));
  });
});
