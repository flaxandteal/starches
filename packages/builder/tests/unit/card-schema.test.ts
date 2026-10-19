import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { CARD_BUDGET_BYTES, cardSchema, loadSearchDefinition, meanCardBytes, resetSearchDefinitions } from "../../src/search-definition";
import { removeWorkDirs, trackedWorkDir } from "../golden/helpers";

const workDir = trackedWorkDir();
const placeGraph = JSON.parse(fs.readFileSync(path.join(workDir, "prebuild/graphs/resource_models/Place.json"), "utf8"));

function schemaFor(yaml: string, graph = placeGraph) {
  const dir = path.join(workDir, brand.projectFolder, "search");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "place.yaml"), yaml);
  return cardSchema(loadSearchDefinition(placeGraph, workDir)!, graph.graph[0]);
}

beforeEach(() => {
  fs.rmSync(path.join(workDir, brand.projectFolder), { recursive: true, force: true });
  resetSearchDefinitions();
});
afterAll(removeWorkDirs);

describe("card schema", () => {
  it("types come from as qualifiers", () => {
    const card = schemaFor("card:\n  status: name_value\n  opened: name_value, as date\n  site: name_value, as link\n  notes: name_value, as markdown\n");
    expect(card.map(({ name, type }) => [name, type])).toEqual([
      ["status", "text"],
      ["opened", "date"],
      ["site", "link"],
      ["notes", "markdown"],
    ]);
    expect(card.every((field) => field.nullable)).toBe(true);
  });

  it("excerpt is markdown", () => {
    expect(schemaFor("card:\n  excerpt: description\n")).toEqual([{ name: "excerpt", type: "markdown", nullable: true }]);
  });

  it("a required node is not nullable", () => {
    const graph = structuredClone(placeGraph);
    graph.graph[0].nodes.find((node: { alias: string }) => node.alias === "street").isrequired = true;
    expect(schemaFor("card:\n  street: street\n  suburb: suburb\n", graph).map((field) => field.nullable)).toEqual([false, true]);
  });

  it("warns when the mean card size exceeds 2 KB", () => {
    const card = [{ name: "excerpt", type: "markdown" as const, nullable: true }, { name: "street", type: "text" as const, nullable: true }];
    const record = (size: number) => ({ rawContent: "é".repeat(size / 2), street: "x" });
    expect(meanCardBytes(card, [record(1000), record(1000)])).toBe(1001);
    expect(meanCardBytes(card, [record(1000), record(4000)])).toBeGreaterThan(CARD_BUDGET_BYTES);
    expect(meanCardBytes(card, [])).toBe(0);
  });
});
