import { afterAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

import { inDir, quietly, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const { loadPreindex, preindexResult } = await import("../../src/preindex-loader");

const asset = (slug: string, registries: string[]) => ({
  slug, type: "Place", content: "", meta: { slug, registries: JSON.stringify(registries) },
});

describe("loadPreindex", () => {
  afterAll(removeWorkDirs);

  it("loads every listed file and collects the registries across them", async () => {
    const workDir = trackedWorkDir();
    fs.mkdirSync(path.join(workDir, "prebuild/preindex"), { recursive: true });
    fs.writeFileSync(path.join(workDir, "a.pi"), JSON.stringify([asset("one", ["Reg A"]), asset("two", ["Reg B"])]));
    fs.writeFileSync(path.join(workDir, "b.pi"), JSON.stringify([asset("three", ["Reg A", "Reg C"])]));

    const { assetMetadata, registriesSet } = await quietly(() =>
      inDir(workDir, () => loadPreindex(["a.pi", "b.pi"], true)));

    expect(assetMetadata.map((a) => a.slug)).toEqual(["one", "two", "three"]);
    expect([...registriesSet].sort()).toEqual(["Reg A", "Reg B", "Reg C"]);
  });

  it("preindexResult names the asker when the preindex was not loaded", () => {
    expect(() => preindexResult({ shared: {} } as never, "the cards emitter"))
      .toThrow("the cards emitter needs the preindex load to run first");
  });
});
