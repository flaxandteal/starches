import { afterAll, expect, it } from "@jest/globals";

import { cli_etl } from "../../src/cli/index";
import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "./helpers";

afterAll(removeWorkDirs);

// place-13 has no resourceinstanceid. The native business-data parser rejects the whole file with
// a parse error today, so none of the other resources in place-public.json are built either.
it("fails the whole file for the resource without a resourceinstanceid", async () => {
  const workDir = trackedWorkDir();
  const outcome = await quietly(() => inDir(workDir, () =>
    cli_etl("prebuild/business_data/place-public.json", undefined, false).then(() => "no error", (e) => String(e))
  ));
  expect(outcome).toMatchSnapshot();
}, 120000);
