import { afterAll, jest, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { CONFIG_FOLDER } from "@starches/contracts/node";
import { CARD_BUDGET_BYTES, cardSchema, firstTileId, indexText, loadGraphConfigs, meanCardBytes, type GraphConfig } from "../../src/search-definition";
import { MetadataExtractor } from "../../src/metadata-extractor";
import { removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";

const workDir = trackedWorkDir();
const models = JSON.parse(fs.readFileSync(path.join(workDir, "prebuild/graphs.json"), "utf8")).models;
const readGraph = (name: string) => JSON.parse(fs.readFileSync(path.join(workDir, `prebuild/graphs/resource_models/${name}.json`), "utf8"));
const placeGraph = readGraph("Place").graph[0];

const load = (config: Record<string, unknown>) => loadGraphConfigs({ sources: [], ...config } as any, models, readGraph, workDir);
const place = (entry: Record<string, unknown>): GraphConfig => load({ graphs: { Place: entry } }).byGraphId.get(PLACE_ID)!;

afterAll(removeWorkDirs);

describe("loading graphs", () => {
  it("expands an alias to its node path once, at load, and takes the first tile unless the rule says all", () => {
    const config = place({ fields: { geometry: "geometry_feature", names: "name_value, all" }, geometry: "geometry", card: ["names"] });
    expect(config.geometry!.field.path).toBe("geometry.geometry_feature");
    expect(config.geometry!.first).toBe(true);
    expect(config.card!.names.field.path).toBe("names.name_value");
    expect(config.card!.names).toMatchObject({ all: true });
    expect(config.card!.names.first).toBeUndefined();
  });

  it("matches a graph by name, class name or id, and falls back to \"*\" for graphs with no entry", () => {
    const configs = load({ graphs: { "*": { text: { characters: 50 } }, place: { text: { warnOnly: true } } } });
    expect(configs.byGraphId.get(PLACE_ID)!.text).toEqual({ characters: 300, warnOnly: true });
    expect(configs.fallback.text).toEqual({ characters: 50, warnOnly: false });
    expect(load({ graphs: { [PLACE_ID]: {} } }).byGraphId.has(PLACE_ID)).toBe(true);
  });

  it.each(["Place", "*"])("stops on text.template for graphs.%s, naming text.index and card", (key) => {
    const config = { graphs: { [key]: { text: { template: "place-index.md" } } } };
    expect(() => load(config)).toThrow(`graphs.${key}.text.template is no longer read; use graphs.${key}.text.index for the search text and graphs.${key}.card for the excerpt`);
  });

  it.each([
    ["graphSettings", "graphs.<graph>"],
    ["indexTemplates", "graphs.<graph>.text.index and graphs.<graph>.card"],
    ["indexCharacters", "graphs.<graph>.text.characters"],
    ["paths", "graphs.<graph>.geometry and graphs.<graph>.location"],
    ["filters", "graphs.<graph>.filters"],
    ["thumbnail", "graphs.<graph>.thumbnail.field"],
    ["files", "graphs.<graph>.files"],
    ["slimFgb", "map.index.slimFgb"],
  ])("rejects the old key %s, naming its replacement", (key, replacement) => {
    expect(() => load({ [key]: {} })).toThrow(`prebuild.json: "${key}" is no longer read; use ${replacement}`);
    expect(() => load({ [key]: {} })).toThrow("See MIGRATION-NOTES.md.");
  });

  it("rejects a search definitions folder", () => {
    const dir = path.join(workDir, brand.projectFolder, "search");
    fs.mkdirSync(dir, { recursive: true });
    try {
      expect(() => load({})).toThrow(/search definitions are no longer read; move each into graphs.<graph>/);
    } finally {
      fs.rmSync(path.join(workDir, brand.projectFolder), { recursive: true, force: true });
    }
  });

  it("rejects an unknown key in a graph entry, and \"*\" setting anything but text", () => {
    expect(() => place({ indx: [] })).toThrow("prebuild.json: graphs.Place.indx: unknown key");
    expect(() => load({ graphs: { "*": { filters: ["a"] } } })).toThrow("prebuild.json: graphs.*.filters: unknown key");
  });

  it("names the file a key is read from: site.yaml, or its file in the config folder", () => {
    const site = path.join(workDir, "site.yaml");
    fs.writeFileSync(site, "");
    try {
      expect(() => place({ indx: [] })).toThrow("site.yaml: graphs.Place.indx: unknown key");
    } finally {
      fs.rmSync(site);
    }
    fs.mkdirSync(path.join(workDir, CONFIG_FOLDER), { recursive: true });
    try {
      expect(() => place({ indx: [] })).toThrow(`${path.join(CONFIG_FOLDER, "graphs", "Place.yaml")}: graphs.Place.indx: unknown key`);
      expect(() => load({ slimFgb: {} })).toThrow(`${path.join(CONFIG_FOLDER, "prebuild.yaml")}: "slimFgb" is no longer read`);
    } finally {
      fs.rmSync(path.join(workDir, brand.projectFolder), { recursive: true, force: true });
    }
  });

  it("rejects an unknown alias with a suggestion, and a use that names no field", () => {
    expect(() => place({ fields: { name: "name_valu" } })).toThrow(/graphs\.Place\.fields\.name: Unknown field "name_valu"\. Did you mean name_value\?/);
    expect(() => place({ fields: { name: "name_value" }, filters: ["nme"] })).toThrow('graphs.Place.filters: "nme" is not a field. Fields: name');
  });

  it("rejects a bad qualifier", () => {
    expect(() => place({ fields: { name: "name_value, the first, all" } })).toThrow('graphs.Place.fields.name: Use one of "the first" and "all", not both');
  });

  it.each([
    ["filters", { filters: ["address"] }],
    ["geometry", { geometry: "address" }],
    ["thumbnail", { thumbnail: { field: "address" } }],
    ["text.index", { text: { index: ["address"] } }],
  ])("rejects a nodegroup where %s needs one string, naming its fields", (use, entry) => {
    expect(() => place({ fields: { address: "addresses" }, ...entry })).toThrow(
      `graphs.Place.${use}: "address" names the nodegroup addresses, which has no single value. Name one of its fields: street, suburb, postcode, county`,
    );
  });

  it("accepts a nodegroup on the card, typed object", () => {
    const config = place({ fields: { address: "addresses, all" }, card: ["address"] });
    expect(cardSchema(config.card!, placeGraph)).toEqual([{ name: "address", type: "object", nullable: true }]);
  });

  it("rejects a reserved card name", () => {
    expect(() => place({ fields: { title: "name_value" }, card: ["title"] })).toThrow('graphs.Place.card: "title" is reserved');
  });

  it("rejects a variant across unrelated branches and accepts one within a branch", () => {
    const fields = { name: "name_value", street: "street", suburb: "suburb" };
    expect(() => place({ fields, text: { index: ["{name}, {street}"] } })).toThrow(/unrelated repeating branches: name_value \(in names\) and street \(in addresses\)/);
    expect(place({ fields, text: { index: ["{street}, {suburb}"] } }).text.index![0].sharedLoop).toBe("addresses");
  });
});

describe("card schema", () => {
  const schemaFor = (fields: Record<string, string>, graph = placeGraph) =>
    cardSchema(place({ fields, card: Object.keys(fields) }).card!, graph);

  it("types come from as qualifiers; excerpt is markdown", () => {
    const card = schemaFor({ status: "name_value", opened: "name_value, as date", site: "name_value, as link", notes: "name_value, as markdown", excerpt: "description" });
    expect(card.map(({ name, type }) => [name, type])).toEqual([
      ["status", "text"],
      ["opened", "date"],
      ["site", "link"],
      ["notes", "markdown"],
      ["excerpt", "markdown"],
    ]);
    expect(card.every((field) => field.nullable)).toBe(true);
  });

  it("a required node is not nullable", () => {
    const graph = structuredClone(placeGraph);
    graph.nodes.find((node: { alias: string }) => node.alias === "street").isrequired = true;
    expect(schemaFor({ street: "street", suburb: "suburb" }, graph).map((field) => field.nullable)).toEqual([false, true]);
  });

  it("warns when the mean card size exceeds 2 KB", () => {
    const card = [{ name: "excerpt", type: "markdown" as const, nullable: true }, { name: "street", type: "text" as const, nullable: true }];
    const record = (size: number) => ({ rawContent: "é".repeat(size / 2), street: "x" });
    expect(meanCardBytes(card, [record(1000), record(1000)])).toBe(1001);
    expect(meanCardBytes(card, [record(1000), record(4000)])).toBeGreaterThan(CARD_BUDGET_BYTES);
    expect(meanCardBytes(card, [])).toBe(0);
  });
});

describe("per record", () => {
  const tiles = [{ tileId: "t2", sortorder: 2 }, { tileId: "t1", sortorder: 1 }];

  it("the first reads the tile with the lowest sortorder; all and a field that does not repeat read every tile", () => {
    const resource: any = { $: { wasmWrapper: { getValuesAtPath: (at: string) => ({ getAllValues: () => (at === "geometry" ? tiles : []) }) } } };
    const config = place({ fields: { first: "geometry_feature", every: "geometry_feature, all", register: "register", names: "name_value" }, card: ["first", "every", "register", "names"] });
    expect(firstTileId(resource, config.card!.first)).toBe("t1");
    expect(firstTileId(resource, config.card!.every)).toBeUndefined();
    expect(firstTileId(resource, config.card!.register)).toBeUndefined();
    expect(firstTileId(resource, config.card!.names)).toBeNull();
  });

  it("fills a variant once per tile", async () => {
    const byTile: Record<string, Record<string, string>> = {
      t1: { "addresses.street": "1 Lane", "addresses.suburb": "Tarn" },
      t2: { "addresses.street": "2 Lane", "addresses.suburb": "Fen" },
    };
    const resource: any = {
      $: {
        getValuesAtPath: (valuePath: string, tileId: string) => [byTile[tileId][valuePath]],
        wasmWrapper: { getValuesAtPath: () => ({ getAllValues: () => tiles }) },
      },
    };
    const config = place({ fields: { street: "street", suburb: "suburb" }, text: { index: ["{street}, {suburb}"] } });
    expect(await indexText(resource, config.text.index!)).toBe("1 Lane, Tarn 2 Lane, Fen");
  });

  describe("getMeta", () => {
    // Category values in the shape CLM gives them: `ancestors` is a property, and the same concept may come back as one object.
    const church = { toString: () => "Religion and Worship" };
    const term = (ancestor: object) => ({ ancestors: Promise.resolve([ancestor]) });
    const values: Record<string, unknown[]> = {
      "descriptions.description": [],
      register: ["Listed"],
      "classifications.classification_details.classification_types": [
        Promise.resolve([term(church), term({ toString: () => "Residential" })]),
        Promise.resolve([term(church), term({ toString: () => "Residential" })]),
      ],
    };
    const asked: [string, string | undefined][] = [];
    const asset = (description: string[] = []) => ({
      __: { wkrm: { modelClassName: "Place", graphId: PLACE_ID } },
      $: {
        getName: async () => "Alpha",
        getValuesAtPath: (valuePath: string, tileId?: string) => {
          if (valuePath === "names.name_value") return tileId === "t1" ? ["Alpha"] : ["Beta"];
          return valuePath === "descriptions.description" ? description : values[valuePath] ?? [];
        },
        wasmWrapper: {
          getValuesAtPath: (valuePath: string, tileId?: string) => {
            asked.push([valuePath, tileId]);
            if (valuePath === "geometry.geometry_feature") {
              return { totalValues: 1, getValue: () => ({ tileData: { type: "Point", coordinates: [tileId === "t1" ? 1 : 2, 0] } }) };
            }
            return { totalValues: 0, getAllValues: () => tiles };
          },
        },
        resource: { scopes: ["public"], resourceinstance: { resourceinstanceid: "r1", descriptors: { slug: "alpha" } } },
      },
    });

    const entry = {
      fields: {
        names: "name_value, all",
        excerpt: "description",
        geometry: "geometry_feature",
        register: "register",
        Category: "classification_types, all, then ancestors.0",
      },
      geometry: "geometry",
      designations: "register",
      filters: ["register", "Category"],
      text: { index: ["names"] },
      card: ["excerpt"],
    };

    async function metaFor(description?: string[]) {
      const config = place(entry);
      const extractor = new MetadataExtractor({} as any, () => config);
      extractor.setConfig({ sources: [] } as any);
      return extractor.getMeta(asset(description), { id: "r1" }, undefined, false);
    }

    it("reads geometry from the first tile, filters and designations as JSON lists, and a then rule as the old dynamic filter did", async () => {
      asked.length = 0;
      const meta = await metaFor();
      expect(asked).toContainEqual(["geometry.geometry_feature", "t1"]);
      expect(JSON.parse(meta.meta.geometry!)).toEqual({ type: "Point", coordinates: [1, 0] });
      expect(meta.meta.location).toBe("[1,0]");
      expect(meta.content).toBe("Alpha Beta");
      expect(meta.meta.register).toBe('["Listed"]');
      expect(meta.meta.designations).toBe('["Listed"]');
      // Distinct objects are kept even with the same text; one object found twice is kept once.
      expect(meta.meta.Category).toBe('["Religion and Worship","Residential","Residential"]');
    });

    it("takes the excerpt from the card, and leaves it empty when the field is empty", async () => {
      expect((await metaFor(["A description"])).meta.rawContent).toBe("A description");
      expect((await metaFor()).meta.rawContent).toBe("");
    });

    it("indexes the title and warns once for a graph with neither text.index nor card", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      const bare = { ...entry, text: {}, card: undefined };
      const config = place(bare);
      const extractor = new MetadataExtractor({} as any, () => config);
      extractor.setConfig({ sources: [] } as any);
      const first = await extractor.getMeta(asset(), { id: "r1" }, undefined, false);
      await extractor.getMeta(asset(), { id: "r2" }, undefined, false);
      expect(first.content).toBe(first.meta.title);
      expect(first.content).not.toBe("");
      expect(first.meta.rawContent).toBe("");
      expect(warn.mock.calls.filter(([message]) => String(message).includes("neither text.index nor card"))).toHaveLength(1);
      warn.mockRestore();
    });
  });
});
