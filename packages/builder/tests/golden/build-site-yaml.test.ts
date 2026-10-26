import { expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { defineBuildTests } from "./define-build-tests";
import { moveToSiteYaml } from "./helpers";

// The public build again, with its config moved from the prebuild JSON into site.yaml.
defineBuildTests(false, (workDir) => moveToSiteYaml(workDir));

it("has the same snapshots as the public build from the legacy prebuild JSON", () => {
  const snapshots = path.join(path.dirname(fileURLToPath(import.meta.url)), "__snapshots__");
  const read = (name: string) => fs.readFileSync(path.join(snapshots, `${name}.test.ts.snap`), "utf8");
  const legacy = read("build-public").split("\nexports[`snapshots the manifest outputs")[0];
  expect(read("build-site-yaml")).toBe(legacy);
});
