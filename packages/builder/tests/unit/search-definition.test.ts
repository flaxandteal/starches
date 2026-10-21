import { afterAll, jest, beforeEach, describe, expect, it } from "@jest/globals";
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

  describe("excerpt fallback", () => {
    function stubAsset(description: string[] = []) {
      const values: Record<string, string[]> = {
        "names.name_value": ["Alpha"],
        "descriptions.description": description,
        register: ["Listed"],
      };
      return {
        __: { wkrm: { modelClassName: "Place", graphId: PLACE_ID } },
        $: {
          getName: async () => "Alpha",
          getValuesAtPath: (valuePath: string) => values[valuePath] ?? [],
          wasmWrapper: { getValuesAtPath: () => ({ totalValues: 0, getAllValues: () => [{ tileId: "t1" }] }) },
          resource: { scopes: ["public"], resourceinstance: { resourceinstanceid: "r1", descriptors: { slug: "alpha" } } },
        },
      };
    }

    async function metaFor(yaml: string, description?: string[]) {
      writeDefinition(yaml);
      const template = jest.fn(async () => "index text$$$template excerpt");
      const extractor = new MetadataExtractor({} as any, {} as any);
      (extractor as any).templateManager = { getTemplateForGraph: () => template };
      extractor.setConfig({ indexTemplates: {}, sources: [], paths: {}, filters: [] } as any);
      const meta = await inDir(workDir, () => extractor.getMeta(stubAsset(description), { id: "r1" }, undefined, false, {}));
      return { meta, template };
    }

    it.each([
      ["card: {}", "index:\n  - name_value\ncard: {}\n"],
      ["no card", "index:\n  - name_value\n"],
      ["a card without excerpt", "index:\n  - name_value\ncard:\n  status: register\n"],
      ["an empty excerpt", "index:\n  - name_value\ncard:\n  excerpt: description\n"],
    ])("renders the index template for %s", async (_name, yaml) => {
      const { meta, template } = await metaFor(yaml);
      expect(template).toHaveBeenCalledTimes(1);
      expect(meta.meta.rawContent).toBe("template excerpt");
      expect(meta.content).toBe("Alpha");
    });

    it("keeps the other card keys when the excerpt falls back", async () => {
      const { meta } = await metaFor("index:\n  - name_value\ncard:\n  status: register\n");
      expect(meta.meta.status).toBe("Listed");
    });

    it("does not render the template when the excerpt resolves", async () => {
      const { meta, template } = await metaFor("index:\n  - name_value\ncard:\n  excerpt: description\n", ["A description"]);
      expect(template).not.toHaveBeenCalled();
      expect(meta.meta.rawContent).toBe("A description");
    });

    it("writes an empty rawContent when there is no template to fall back on", async () => {
      writeDefinition("index:\n  - name_value\ncard:\n  excerpt: description\n");
      const extractor = new MetadataExtractor({} as any, {} as any);
      (extractor as any).templateManager = { getTemplateForGraph: () => undefined };
      extractor.setConfig({ indexTemplates: {}, sources: [], paths: {}, filters: [] } as any);
      const meta = await inDir(workDir, () => extractor.getMeta(stubAsset(), { id: "r1" }, undefined, false, {}));
      expect(meta.meta.rawContent).toBe("");
    });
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
