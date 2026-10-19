import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { applySearchDefinition, loadSearchDefinition, resetSearchDefinitions, searchDefinitionFor } from "../../src/search-definition";
import { MetadataExtractor } from "../../src/metadata-extractor";
import { inDir, removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";

const workDir = trackedWorkDir();
const placeGraph = JSON.parse(fs.readFileSync(path.join(workDir, "prebuild/graphs/resource_models/Place.json"), "utf8"));

function writeDefinition(yaml: string) {
  const dir = path.join(workDir, brand.projectFolder, "search");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "place.yaml"), yaml);
}

function load() {
  return loadSearchDefinition(placeGraph, workDir);
}

beforeEach(() => {
  fs.rmSync(path.join(workDir, brand.projectFolder), { recursive: true, force: true });
  resetSearchDefinitions();
});
afterAll(removeWorkDirs);

describe("search definition", () => {
  it("no file gives null and the old route", async () => {
    expect(load()).toBeNull();
    expect(await inDir(workDir, () => searchDefinitionFor(PLACE_ID))).toBeNull();
  });

  it("rejects an unknown alias with a suggestion", () => {
    writeDefinition("index:\n  - name_value\n  - name_valu\n");
    expect(load).toThrow(/place\.yaml:3: Unknown field "name_valu".*Did you mean name_value\?/);
  });

  it("rejects a reserved card key", () => {
    writeDefinition("card:\n  title: name_value\n");
    expect(load).toThrow(/place\.yaml:2: Card key "title" is reserved/);
  });

  it("rejects a variant across unrelated branches", () => {
    writeDefinition('index:\n  - "{name_value}, {street}"\n');
    expect(load).toThrow(/place\.yaml:2: .*unrelated repeating branches: name_value \(in names\) and street \(in addresses\)/);
  });

  it("accepts a variant within one branch", () => {
    writeDefinition('index:\n  - "{street}, {suburb}"\n');
    expect(load()?.index?.[0].sharedLoop).toBe("addresses");
  });

  it("rejects an unknown top-level key", () => {
    writeDefinition("indx:\n  - name_value\n");
    expect(load).toThrow(/place\.yaml:1: Unknown key "indx".*Did you mean index\?/);
  });

  it("prebuild.json keys fall back per key", async () => {
    writeDefinition(
      [
        "index:",
        "  - name_value",
        "card:",
        "  excerpt: description",
        "  status: register",
        "geometry: geometry_feature",
        "",
      ].join("\n"),
    );
    const values: Record<string, string[]> = {
      "names.name_value": ["Alpha"],
      "descriptions.description": ["A description"],
      register: ["Listed"],
    };
    const asked: string[] = [];
    const empty = { totalValues: 0, getAllValues: () => [{ tileId: "t1" }] };
    const asset = {
      __: { wkrm: { modelClassName: "Place", graphId: PLACE_ID } },
      $: {
        getName: async () => "Alpha",
        getValuesAtPath: (valuePath: string) => values[valuePath] ?? [],
        wasmWrapper: {
          getValuesAtPath: (valuePath: string) => {
            asked.push(valuePath);
            return empty;
          },
        },
        resource: { scopes: ["public"], resourceinstance: { resourceinstanceid: "r1", descriptors: { slug: "alpha" } } },
      },
    };
    const extractor = new MetadataExtractor({} as any, {} as any);
    extractor.setConfig({
      indexTemplates: {},
      sources: [],
      paths: { geometry: ".legacy.geometry", location: ".legacy.location" },
      filters: [{ name: "register", graph: "Place", path: ".register", type: "array" }],
    } as any);

    const meta = await inDir(workDir, () => extractor.getMeta(asset, { id: "r1" }, undefined, false, { register: "Listed" }));

    expect(asked).toContain("geometry.geometry_feature");
    expect(asked).not.toContain(".legacy.geometry");
    expect(asked).toContain(".legacy.location");
    expect(meta.content).toBe("Alpha");
    expect(meta.meta.rawContent).toBe("A description");
    expect(meta.meta.status).toBe("Listed");
    expect(meta.meta.register).toBe('["Listed"]');
  });

  it("fills a variant once per tile", async () => {
    writeDefinition('index:\n  - "{street}, {suburb}"\n');
    const byTile: Record<string, Record<string, string>> = {
      t1: { "addresses.street": "1 Lane", "addresses.suburb": "Tarn" },
      t2: { "addresses.street": "2 Lane", "addresses.suburb": "Fen" },
    };
    const resource = {
      $: {
        getValuesAtPath: (valuePath: string, tileId: string) => [byTile[tileId][valuePath]],
        wasmWrapper: { getValuesAtPath: () => ({ getAllValues: () => [{ tileId: "t2", sortorder: 2 }, { tileId: "t1", sortorder: 1 }] }) },
      },
    };
    const applied = await applySearchDefinition(resource, load()!);
    expect(applied.content).toBe("1 Lane, Tarn 2 Lane, Fen");
  });
});
