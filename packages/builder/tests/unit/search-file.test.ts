import { afterAll, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { cardSchema, cardValues, indexText, loadGraphConfigs, type GraphConfig } from "../../src/search-definition";
import { removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const PLACE_ID = "1878a189-d21a-5c1a-8eb1-e609b97abe70";

const workDir = trackedWorkDir();
const models = JSON.parse(fs.readFileSync(path.join(workDir, "prebuild/graphs.json"), "utf8")).models;
const readGraph = (name: string) => JSON.parse(fs.readFileSync(path.join(workDir, `prebuild/graphs/resource_models/${name}.json`), "utf8"));
const placeGraph = readGraph("Place").graph[0];
const pages = path.join(workDir, brand.projectFolder, "pages");

const place = (entry: Record<string, unknown>): GraphConfig =>
  loadGraphConfigs({ sources: [], graphs: { Place: entry } } as any, models, readGraph, workDir).byGraphId.get(PLACE_ID)!;

/** Writes `pages/place.search.md` and loads Place from it. */
function fromFile(source: string, entry: Record<string, unknown> = {}): GraphConfig {
  fs.mkdirSync(pages, { recursive: true });
  fs.writeFileSync(path.join(pages, "place.search.md"), source);
  return place({ search: "pages/place.search.md", ...entry });
}

afterAll(removeWorkDirs);

// Two names tiles and two address tiles; the second address has no suburb.
const tiles: Record<string, { tileId: string; sortorder: number }[]> = {
  names: [{ tileId: "n2", sortorder: 2 }, { tileId: "n1", sortorder: 1 }],
  addresses: [{ tileId: "a1", sortorder: 1 }, { tileId: "a2", sortorder: 2 }],
};
const byTile: Record<string, Record<string, string>> = {
  n1: { "names.name_value": "Alpha", "names.name_use_type": "Primary" },
  n2: { "names.name_value": "Beta | Gamma", "names.name_use_type": "Alternative" },
  a1: { "addresses.street": "1 Lane", "addresses.suburb": "Tarn", "addresses.postcode": "BT1" },
  a2: { "addresses.street": "2 Lane", "addresses.postcode": "BT2" },
};
const resource: any = {
  $: {
    getValuesAtPath: (valuePath: string, tileId?: string) => {
      const ids = tileId ? [tileId] : Object.values(tiles).flat().map((tile) => tile.tileId);
      return ids.flatMap((id) => (byTile[id]?.[valuePath] ? [byTile[id][valuePath]] : []));
    },
    wasmWrapper: { getValuesAtPath: (at: string) => ({ getAllValues: () => tiles[at] ?? [] }) },
    resource: { resourceinstance: { resourceinstanceid: "r1" } },
  },
};

describe("a search file", () => {
  it("gives the same search text as the equivalent inline text.index", async () => {
    const inline = place({
      fields: { names: "name_value, all", street: "street", suburb: "suburb", postcode: "postcode" },
      text: { index: ["names", "{street}, {suburb}", "{postcode}"] },
    });
    const file = fromFile('## Searchable\n\n- name_value, all\n- "{street}, {suburb}"\n- {postcode}\n');
    const text = await indexText(resource, inline.text.index!);
    expect(text).toBe("Alpha Beta | Gamma 1 Lane, Tarn 2 Lane,  BT1");
    expect(await indexText(resource, file.text.index!)).toBe(text);
  });

  it("gives plain card keys, taking the first tile unless the rule says all", async () => {
    const config = fromFile("## Card\n\n- names: name_value, all\n- street: street\n");
    expect(Object.keys(config.card!)).toEqual(["names", "street"]);
    expect(await cardValues(resource, config.card!, config.markdownCard)).toEqual({ names: "Alpha, Beta | Gamma", street: "1 Lane" });
  });

  it("gives a markdown key as a table with a row per tile, typed markdown in the card schema", async () => {
    const config = fromFile("## Card\n\n### excerpt\n\n| | |\n|---|---|\n| **Street:** | street |\n| **Postcode:** | postcode |\n");
    expect(cardSchema(config.card!, placeGraph, config.markdownCard)).toEqual([{ name: "excerpt", type: "markdown", nullable: true }]);
    expect((await cardValues(resource, config.card!, config.markdownCard)).rawContent).toBe(
      "| | |\n|---|---|\n| **Street:** | 1 Lane |\n| **Street:** | 2 Lane |\n| **Postcode:** | BT1 |\n| **Postcode:** | BT2 |",
    );
  });

  it("fills placeholders and label from in a table cell, per tile, escaping the cell", async () => {
    const config = fromFile('## Card\n\n### details\n\n| | |\n|---|---|\n| Address | "{street}, {suburb}" |\n| Name | name_value, label from name_use_type |\n\nAfter.\n');
    expect((await cardValues(resource, config.card!, config.markdownCard)).details).toBe(
      "| | |\n|---|---|\n| Address | 1 Lane, Tarn |\n| Address | 2 Lane,  |\n| Primary | Alpha |\n| Alternative | Beta \\| Gamma |\n\nAfter.",
    );
  });

  it("leaves out a markdown key whose rows are all empty", async () => {
    const config = fromFile("## Card\n\n### notes\n\n| | |\n|---|---|\n| Note | description |\n");
    expect(await cardValues(resource, config.card!, config.markdownCard)).toEqual({});
  });

  it("is an error alongside inline text.index or card, naming the graph", () => {
    fromFile("## Searchable\n\n- name_value\n");
    expect(() => place({ search: "pages/place.search.md", fields: { names: "name_value" }, card: ["names"] })).toThrow(
      "prebuild.json: graphs.Place sets both search and card; keep one",
    );
    expect(() => place({ search: "pages/place.search.md", text: { index: ["x"] } })).toThrow("graphs.Place sets both search and text.index");
  });

  it("reports unknown fields and reserved keys with the file and line", () => {
    const file = path.join(pages, "place.search.md");
    expect(() => fromFile("## Searchable\n\n- name_valu\n\n## Card\n\n- title: name_value\n")).toThrow(`${file}:3: Unknown field "name_valu". Did you mean name_value?`);
    expect(() => fromFile("## Card\n\n- title: name_value\n")).toThrow(`${file}: "title" is reserved`);
    expect(() => fromFile("## Card\n\n### notes\n\n| | |\n|---|---|\n| Note | descripton |\n")).toThrow(`${file}:7: Unknown field "descripton"`);
    expect(() => place({ search: "pages/missing.search.md" })).toThrow("graphs.Place.search:");
  });
});
