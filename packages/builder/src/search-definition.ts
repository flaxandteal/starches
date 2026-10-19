import fs from "fs";
import path from "path";
import { Ajv } from "ajv";
import { LineCounter, parseDocument } from "yaml";
import { Marked } from "marked";
import markedPlaintify from "marked-plaintify";
import { brand, searchDefinitionSchema, type SearchDefinition } from "@starches/contracts";
import { closest, parseFieldRule, plan, indexGraph } from "@starches/templates";
import type { GraphJson, Page, PlannedRule, ResolvedField } from "@starches/templates";
import { resolveField } from "@starches/templates/runtime";
import type { PlanResource } from "@starches/templates/runtime";
import { safeJsonParseFile } from "./safe-utils";

const RESERVED_CARD_KEYS = [
  "resourceinstanceid", "graphid", "title", "slug", "designations", "scopes", "registries",
  "geometry", "location", "thumbnailUrl", "thumbnailAltText",
];

/** One index string: literal text and rules. A plain rule is a single part; `{alias}` placeholders make a variant. */
interface IndexEntry {
  parts: (string | PlannedRule)[];
  /** The deepest repeating node every placeholder shares, so a variant is filled in once per tile of it. */
  sharedLoop?: string;
}

export interface ResolvedSearchDefinition {
  file: string;
  weights?: Record<string, number | undefined>;
  index?: IndexEntry[];
  card?: Record<string, PlannedRule>;
  filters?: Record<string, PlannedRule>;
  thumbnail?: { path: string; identifier?: string[] };
  geometryPath?: string;
  locationPath?: string;
}

export interface AppliedSearchDefinition {
  /** The joined index text, or undefined when the definition has no `index`. */
  content?: string;
  /** Card keys as meta values, with `excerpt` under `rawContent`. */
  meta: Record<string, string>;
  /** Filter name to a JSON array of values, as `meta` holds them. */
  filters: Record<string, string>;
}

class DefinitionError extends Error {
  constructor(file: string, line: number | undefined, message: string) {
    super(`${file}${line ? `:${line}` : ""}: ${message}`);
  }
}

const plaintify = new Marked({ gfm: true }).use(markedPlaintify());

let validator: ReturnType<Ajv["compile"]> | undefined;

function loopAliases(field: ResolvedField): string[] {
  return field.chain.filter((step) => step.loop).map((step) => step.alias);
}

type LineOf = (at: (string | number)[], keyOf?: string) => number | undefined;

function validateShape(file: string, value: unknown, lineOf: LineOf) {
  validator ??= new Ajv({ allErrors: true }).compile(searchDefinitionSchema as object);
  if (validator(value)) return;
  const allowed = Object.keys(searchDefinitionSchema.properties);
  const messages = (validator.errors ?? []).map((error) => {
    const at = error.instancePath.split("/").slice(1);
    const key = error.params.additionalProperty as string | undefined;
    if (key && at.length === 0) {
      const near = closest(key, allowed);
      return new DefinitionError(file, lineOf(at, key), `Unknown key "${key}". Allowed: ${allowed.join(", ")}.${near ? ` Did you mean ${near}?` : ""}`).message;
    }
    return new DefinitionError(file, lineOf(at, key), `${error.instancePath || "/"} ${error.message}`).message;
  });
  throw new Error(messages.join("\n"));
}

/** Reads `<projectFolder>/search/<graph slug>.yaml`, checks it against the schema and the graph, and returns null when there is no file. */
export function loadSearchDefinition(graphJson: GraphJson | { graph: GraphJson[] }, siteDir = "."): ResolvedSearchDefinition | null {
  const graph = "graph" in graphJson ? graphJson.graph[0] : graphJson;
  const info = indexGraph(graph);
  const slug = (graph as { slug?: string }).slug ?? info.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const file = path.join(siteDir, brand.projectFolder, "search", `${slug}.yaml`);
  if (!fs.existsSync(file)) return null;

  const lines = new LineCounter();
  const doc = parseDocument(fs.readFileSync(file, "utf8"), { lineCounter: lines });
  if (doc.errors.length > 0) {
    throw new Error(doc.errors.map((e) => new DefinitionError(file, e.linePos?.[0].line, e.message).message).join("\n"));
  }
  const lineOf: LineOf = (at, keyOf) => {
    let node = doc.getIn(at, true) as { range?: number[]; items?: { key: { value: unknown; range: number[] } }[] } | undefined;
    if (keyOf !== undefined) node = node?.items?.find((pair) => pair.key.value === keyOf)?.key;
    return node?.range ? lines.linePos(node.range[0]).line : undefined;
  };
  const def = (doc.toJS() ?? {}) as SearchDefinition;
  validateShape(file, def, lineOf);

  // Every rule goes into one planner call, so a bad alias is reported with the line it was written on.
  const texts: { text: string; line: number }[] = [];
  const add = (text: string, at: (string | number)[]) => texts.push({ text, line: lineOf(at) ?? 1 }) - 1;

  const indexRefs = (def.index ?? []).map((entry, i) => {
    const pieces = entry.split(/\{([^}]*)\}/);
    // split keeps the captured placeholders at the odd positions
    const parts = pieces.map((piece, p) => (p % 2 === 1 ? add(piece, ["index", i]) : piece));
    return entry.includes("{") ? parts : [add(entry, ["index", i])];
  });
  const refsOf = (map: Record<string, string | undefined> | undefined, key: string) =>
    Object.fromEntries(Object.entries(map ?? {}).map(([name, rule]) => [name, add(rule!, [key, name])]));
  const cardRefs = refsOf(def.card, "card");
  const filterRefs = refsOf(def.filters, "filters");
  Object.keys(def.weights ?? {}).forEach((alias) => add(alias, ["weights", alias]));
  const thumbnailRef = def.thumbnail ? add(def.thumbnail.field, ["thumbnail", "field"]) : undefined;
  const geometryRef = def.geometry ? add(def.geometry, ["geometry"]) : undefined;
  const locationRef = def.location ? add(def.location, ["location"]) : undefined;

  const items = texts.map(({ text, line }) => {
    const parsed = parseFieldRule(text, line);
    if ("error" in parsed) throw new DefinitionError(file, parsed.error.line, parsed.error.message);
    return { type: "text" as const, line, rule: parsed.rule };
  });
  const page: Page = {
    frontmatter: { model: info.name, hideEmpty: false, repeats: "list", icons: false, view: "public" },
    intro: [],
    sections: [{ type: "section", line: 1, title: "", blocks: [{ type: "group", line: 1, title: "", attrs: {}, items }] }],
  };
  const result = plan(page, graph);
  if (result.errors.length > 0) {
    throw new Error(result.errors.map((e) => new DefinitionError(file, e.line, e.message).message).join("\n"));
  }
  const group = result.plan.sections[0].blocks[0];
  const planned = (group.type === "group" ? group.items : []).flatMap((item) => (item.type === "text" ? [item.rule] : []));

  const resolved: ResolvedSearchDefinition = { file };
  if (def.weights) {
    resolved.weights = def.weights;
    console.log(`${file}: weights are recorded but not applied until Pagefind 1.5 is in use`);
  }
  if (def.index) {
    resolved.index = indexRefs.map((refs, i) => {
      const parts = refs.map((ref) => (typeof ref === "number" ? planned[ref] : ref));
      const rules = parts.filter((part): part is PlannedRule => typeof part !== "string");
      const looping = rules.filter((rule) => loopAliases(rule.field).length > 0);
      const shared = looping.length === 0 ? [] : loopAliases(looping[0].field).filter((alias) => looping.every((rule) => loopAliases(rule.field).includes(alias)));
      if (looping.length > 0 && shared.length === 0) {
        const names = looping.map((rule) => `${rule.field.alias} (in ${loopAliases(rule.field).at(-1)})`).join(" and ");
        throw new DefinitionError(file, lineOf(["index", i]), `"${def.index![i]}" mixes fields from unrelated repeating branches: ${names}`);
      }
      return { parts, sharedLoop: shared.at(-1) };
    });
  }
  const pick = (refs: Record<string, number | undefined>) => Object.fromEntries(Object.entries(refs).map(([name, ref]) => [name, planned[ref!]]));
  if (def.card) {
    const reserved = Object.keys(def.card).find((key) => RESERVED_CARD_KEYS.includes(key));
    if (reserved) {
      throw new DefinitionError(file, lineOf(["card", reserved]), `Card key "${reserved}" is reserved. Reserved keys: ${RESERVED_CARD_KEYS.join(", ")}`);
    }
    resolved.card = pick(cardRefs);
  }
  if (def.filters) resolved.filters = pick(filterRefs);
  if (thumbnailRef !== undefined) {
    resolved.thumbnail = { path: planned[thumbnailRef].field.path };
    if (def.thumbnail?.identifier) resolved.thumbnail.identifier = def.thumbnail.identifier;
  }
  if (geometryRef !== undefined) resolved.geometryPath = planned[geometryRef].field.path;
  if (locationRef !== undefined) resolved.locationPath = planned[locationRef].field.path;
  return resolved;
}

const byGraphId = new Map<string, ResolvedSearchDefinition | null>();

/** The search definition for a graph id, or null; the graph is read from `prebuild/` once and the result cached. */
export async function searchDefinitionFor(graphId: string): Promise<ResolvedSearchDefinition | null> {
  const cached = byGraphId.get(graphId);
  if (cached !== undefined) return cached;
  const graphs = await safeJsonParseFile<{ models: Record<string, { name: string }> }>("prebuild/graphs.json");
  const model = graphs.models?.[graphId];
  const found = model
    ? loadSearchDefinition(await safeJsonParseFile<{ graph: GraphJson[] }>(`prebuild/graphs/resource_models/${model.name}.json`))
    : null;
  byGraphId.set(graphId, found);
  return found;
}

function texts(values: { text: string }[]): string {
  return values.map((value) => value.text).join(", ");
}

async function tileIds(resource: PlanResource, field: ResolvedField, alias: string): Promise<string[]> {
  const upTo = field.chain.slice(0, field.chain.findIndex((step) => step.alias === alias) + 1);
  const values = resource.$.wasmWrapper.getValuesAtPath(upTo.map((step) => step.alias).join(".")).getAllValues();
  const sorted = [...values].sort((a, b) => (a.sortorder ?? Number.MAX_SAFE_INTEGER) - (b.sortorder ?? Number.MAX_SAFE_INTEGER));
  return sorted.flatMap((value) => (value.tileId ? [value.tileId] : []));
}

async function indexLines(resource: PlanResource, entry: IndexEntry): Promise<string[]> {
  const [only] = entry.parts;
  if (entry.parts.length === 1 && typeof only !== "string") {
    const values = await resolveField(resource, only);
    return Promise.all(values.map((value) => (value.kind === "markdown" ? plaintify.parse(value.text) : value.text)));
  }
  const rules = entry.parts.filter((part): part is PlannedRule => typeof part !== "string");
  const looping = rules.find((rule) => loopAliases(rule.field).length > 0);
  const tiles: (string | undefined)[] = entry.sharedLoop ? await tileIds(resource, looping!.field, entry.sharedLoop) : [undefined];
  const lines: string[] = [];
  for (const tileId of tiles) {
    let line = "";
    let anyValue = false;
    for (const part of entry.parts) {
      if (typeof part === "string") {
        line += part;
        continue;
      }
      const inTile = tileId !== undefined && loopAliases(part.field).includes(entry.sharedLoop!);
      const text = texts(await resolveField(resource, part, inTile ? tileId : undefined));
      anyValue ||= text !== "";
      line += text;
    }
    if (anyValue) lines.push(line);
  }
  return lines;
}

/** Resolves each rule of a definition on one loaded resource, with `resolveField` only, never a full render. */
export async function applySearchDefinition(resource: PlanResource, def: ResolvedSearchDefinition): Promise<AppliedSearchDefinition> {
  const applied: AppliedSearchDefinition = { meta: {}, filters: {} };
  if (def.index) {
    const lines: string[] = [];
    for (const entry of def.index) lines.push(...(await indexLines(resource, entry)));
    applied.content = lines.join(" ");
  }
  for (const [key, rule] of Object.entries(def.card ?? {})) {
    const text = texts(await resolveField(resource, rule));
    if (text) applied.meta[key === "excerpt" ? "rawContent" : key] = text;
  }
  for (const [name, rule] of Object.entries(def.filters ?? {})) {
    const values = await resolveField(resource, rule);
    applied.filters[name] = JSON.stringify(values.map((value) => value.text));
  }
  return applied;
}

export type CardField = { name: string; type: "text" | "date" | "link" | "markdown"; nullable: boolean };

/** Over this mean size, in bytes of card values per record, the search index grows noticeably. */
export const CARD_BUDGET_BYTES = 2048;

/** The card keys of a definition with each one's type (`as` qualifier, markdown for excerpt) and whether its node is optional in the graph. */
export function cardSchema(def: ResolvedSearchDefinition, graph: { nodes: { alias: string | null; isrequired?: boolean }[] }): CardField[] {
  return Object.entries(def.card ?? {}).map(([name, rule]) => {
    const node = graph.nodes.find((candidate) => candidate.alias === rule.field.alias);
    return {
      name,
      type: name === "excerpt" ? "markdown" : (rule.as ?? "text"),
      nullable: !node?.isrequired,
    };
  });
}

/** The mean UTF-8 length of a model's card values over its records, where each is the record's meta (excerpt is held as rawContent). */
export function meanCardBytes(card: CardField[], records: Record<string, string | undefined>[]): number {
  if (records.length === 0) return 0;
  let total = 0;
  for (const meta of records) {
    for (const { name } of card) {
      total += Buffer.byteLength(meta[name === "excerpt" ? "rawContent" : name] ?? "");
    }
  }
  return total / records.length;
}

/** Forgets the cached definitions, for tests that change the files under one graph id. */
export function resetSearchDefinitions() {
  byGraphId.clear();
}
