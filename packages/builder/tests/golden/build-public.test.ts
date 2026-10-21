import { expect, it, jest } from "@jest/globals";
import fs from "fs";
import { brand } from "@starches/contracts";

import { defineBuildTests } from "./define-build-tests";

// A second build in this file would reuse the first one's pagefind service, so take the manifest
// from the one build as it is written.
let manifestJson = "";
const writeFile = fs.promises.writeFile.bind(fs.promises);
jest.spyOn(fs.promises, "writeFile").mockImplementation(async (file, data, ...rest) => {
  if (String(file).endsWith(brand.manifestFile)) manifestJson = String(data);
  return writeFile(file, data, ...rest);
});

defineBuildTests(false);

it("snapshots the manifest outputs the build wrote", () => {
  const { outputs } = JSON.parse(manifestJson);
  expect(Object.keys(outputs).length).toBeGreaterThan(0);
  expect(outputs).toMatchSnapshot();
});
