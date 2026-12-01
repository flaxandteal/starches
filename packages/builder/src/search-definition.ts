import fs from "fs";
import path from "path";
import { Ajv, type ErrorObject } from "ajv";
import { Marked } from "marked";
import markedPlaintify from "marked-plaintify";
import { brand, prebuildSchema, type GraphIndexConfig, type PrebuildConfig } from "@starches/contracts";
import { configFileFor } from "@starches/contracts/node";
import { indexGraph, loopAliases, parseFieldRule, parseSearch, placeholderPieces, plan } from "@starches/templates";
import type { GraphJson, Page, Plan, PlannedRule, ResolvedField } from "@starches/templates";
import { renderSection, resolveField, resolveGroup } from "@starches/templates/runtime";
import type { PlanResource } from "@starches/templates/runtime";

/** Keys the site config no longer reads, each with what replaced it. */
const REPLACED_KEYS: Record<string, string> = {
  graphSettings: "graphs.<graph>",
  indexTemplates: "graphs.<graph>.text.index and graphs.<graph>.card",
  indexCharacters: "graphs.<graph>.text.characters",
  indexCharactersWarnOnly: "graphs.<graph>.text.warnOnly",
  paths: "graphs.<graph>.geometry and graphs.<graph>.location, each naming a field",
  filters: "graphs.<graph>.filters, naming fields",
  thumbnail: "graphs.<graph>.thumbnail.field",
  files: "graphs.<graph>.files",
  slimFgb: "map.index.slimFgb",
};

const STRING_USES = ["filters", "geometry", "location", "thumbnail", "registries", "designations", "text.index"];

const RESERVED_CARD_KEYS = [
  "resourceinstanceid", "graphid", "title", "slug", "designations", "scopes", "registries",
  "geometry", "location", "thumbnailUrl", "thumbnailAltText",
];

export interface FileConfig {
  node: string;
  prefix: string;
  variants?: {[alias: string]: string};
  matchUrlPrefix?: string;
}

/** One index string: literal text and rules. A plain field name is a single part; `{name}` placeholders make a variant. */
interface IndexEntry {
  /** The string as written in `text.index`. */
  source: string;
  /** The graph's `text.characters`, for the oversize warning. */
  characters: number;
  parts: (string | PlannedRule)[];
  /** The deepest repeating node every placeholder shares, so a variant is filled in once per tile of it. */
  sharedLoop?: string;
}

/** One graph's entry of `graphs` in the site config, with every rule planned against the graph. */
export interface GraphConfig {
  text: { index?: IndexEntry[]; characters: number; warnOnly: boolean };
  card?: Record<string, PlannedRule>;
  /** Card keys from a search file's `### key` headings, each planned as a one-section page. */
  markdownCard?: Record<string, Plan>;
  filters: Record<string, PlannedRule>;
  geometry?: PlannedRule;
  location?: PlannedRule;
  thumbnail?: { path: string; identifier?: string[] };
  registries?: PlannedRule;
  designations?: PlannedRule;
  files: FileConfig[];
  template?: string;
  slugPrefixes?: string[];
}

export interface GraphConfigs {
  byGraphId: Map<string, GraphConfig>;
  /** From `graphs["*"]`, for graphs with no entry of their own. */
  fallback: GraphConfig;
}

const plaintify = new Marked({ gfm: true }).use(markedPlaintify());

let validator: ReturnType<Ajv["compile"]> | undefined;

function textConfig(text: GraphIndexConfig["text"]): GraphConfig["text"] {
  return { characters: text?.characters ?? 300, warnOnly: text?.warnOnly ?? false };
}

/** Strip whitespace and lowercase, so "Heritage Place" and "HeritagePlace" compare equal. */
export function normalizeGraphName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

function graphIdFor(key: string, models: {[graphId: string]: {name: string}}): string | undefined {
  if (models[key]) return key;
  return Object.keys(models).find((graphId) => normalizeGraphName(models[graphId].name) === normalizeGraphName(key));
}

/** Every filter name in `graphs`, in order of first mention: each record lists them all, empty where its graph has none. */
export function filterNames(config: PrebuildConfig | undefined): string[] {
  const names = new Set<string>();
  for (const [key, entry] of Object.entries(config?.graphs ?? {})) {
    if (key === "*") continue;
    for (const name of (entry as GraphIndexConfig).filters ?? []) names.add(name);
  }
  return [...names];
}

/** Errors for keys the site config no longer reads, a `search/` folder, and anything the schema rejects. */
function shapeErrors(config: PrebuildConfig, siteDir: string): string[] {
  const errors: string[] = [];
  for (const [key, replacement] of Object.entries(REPLACED_KEYS)) {
    if (key in config) errors.push(`${configFileFor(siteDir, key)}: "${key}" is no longer read; use ${replacement}. See MIGRATION-NOTES.md.`);
  }
  for (const [key, entry] of Object.entries(config.graphs ?? {})) {
    if ((entry as GraphIndexConfig).text?.template !== undefined) {
      errors.push(`${configFileFor(siteDir, `graphs.${key}`)}: graphs.${key}.text.template is no longer read; use graphs.${key}.text.index for the search text and graphs.${key}.card for the excerpt. See MIGRATION-NOTES.md.`);
    }
  }
  const searchDir = path.join(siteDir, brand.projectFolder, "search");
  if (fs.existsSync(searchDir)) {
    errors.push(`${searchDir}: search definitions are no longer read; move each into graphs.<graph> in the site config. See MIGRATION-NOTES.md.`);
  }
  validator ??= new Ajv({ allErrors: true }).compile(prebuildSchema as object);
  if (!validator(config)) errors.push(...schemaErrorMessages(validator.errors, siteDir));
  return errors;
}

/** One `<config file>: <key path>: <problem>` line per schema error; `under` is the key path the validated object sits at. */
export function schemaErrorMessages(errors: ErrorObject[] | null | undefined, siteDir: string, under?: string): string[] {
  return (errors ?? []).map((error) => {
    const at = [under, ...error.instancePath.split("/").slice(1)].filter(Boolean).join(".") || "(root)";
    const extra = error.params.additionalProperty as string | undefined;
    return `${configFileFor(siteDir, at)}: ${at}${extra ? `.${extra}: unknown key` : `: ${error.message}`}`;
  });
}

function checkReserved(keys: string[], where: string, errors: string[]): void {
  const reserved = keys.find((name) => RESERVED_CARD_KEYS.includes(name));
  if (reserved) errors.push(`${where}: "${reserved}" is reserved. Reserved names: ${RESERVED_CARD_KEYS.join(", ")}`);
}

/**
 * Plans `graphs.<key>.search` into `resolved`: the searchable entries and plain card keys go through planGraph as
 * if written inline, each with a field per alias or rule, so they behave exactly as `text.index` and `card` do.
 */
function planSearchFile(key: string, entry: GraphIndexConfig, graph: GraphJson, siteDir: string, errors: string[], resolved: GraphConfig): void {
  const inline = ["text.index", "card"].filter((use) => (use === "card" ? entry.card : entry.text?.index) !== undefined);
  if (inline.length > 0) {
    errors.push(`${configFileFor(siteDir, `graphs.${key}`)}: graphs.${key} sets both search and ${inline.join(" and ")}; keep one`);
    return;
  }
  const file = path.join(siteDir, brand.projectFolder, entry.search!);
  if (!fs.existsSync(file)) {
    errors.push(`${configFileFor(siteDir, `graphs.${key}`)}: graphs.${key}.search: ${file} does not exist`);
    return;
  }
  const { file: parsed, errors: parseErrors } = parseSearch(fs.readFileSync(file, "utf8"));
  for (const { line, message } of parseErrors) errors.push(`${file}:${line}: ${message}`);
  if (parseErrors.length > 0) return;

  const fieldLines: Record<string, number> = {};
  const at = (use: string) => (use.startsWith("fields.") ? `${file}:${fieldLines[use.slice("fields.".length)]}` : file);

  const searchFields: Record<string, string> = {};
  for (const { line, text } of parsed.searchable) {
    const names = text.includes("{") ? placeholderPieces(text).filter((_piece, i) => i % 2 === 1) : [text];
    for (const name of names) {
      searchFields[name] = name;
      fieldLines[name] ??= line;
    }
  }
  if (parsed.searchable.length > 0) {
    const index = parsed.searchable.map(({ text }) => text);
    resolved.text.index = planGraph(key, { fields: searchFields, text: { ...entry.text, index } }, graph, errors, siteDir, at).text.index;
  }

  if (parsed.card.length === 0) return;
  checkReserved(parsed.card.map(({ key: name }) => name), file, errors);
  const cardFields: Record<string, string> = {};
  for (const card of parsed.card) {
    if ("rule" in card) {
      cardFields[card.key] = card.rule;
      fieldLines[card.key] = card.line;
    }
  }
  const plain = planGraph(key, { fields: cardFields, card: Object.keys(cardFields) }, graph, errors, siteDir, at).card ?? {};
  resolved.card = {};
  for (const card of parsed.card) {
    if ("rule" in card) {
      if (plain[card.key]) resolved.card[card.key] = plain[card.key];
      continue;
    }
    const page: Page = {
      frontmatter: { model: indexGraph(graph).name, hideEmpty: true, repeats: "rows", icons: false, view: "public" },
      intro: [],
      sections: [card.section],
    };
    const result = plan(page, graph);
    for (const { line, message } of result.errors) errors.push(`${file}:${line}: ${message.replace(/ \(line \d+\)/, "")}`);
    resolved.markdownCard ??= {};
    resolved.markdownCard[card.key] = result.plan;
  }
}

/** Plans one graph's fields and checks every name its uses refer to; errors are pushed with where they come from. */
function planGraph(key: string, entry: GraphIndexConfig, graph: GraphJson | undefined, errors: string[], siteDir: string, where = (use: string) => `${configFileFor(siteDir, `graphs.${key}`)}: graphs.${key}.${use}`): GraphConfig {
  const fields = (entry.fields ?? {}) as Record<string, string>;
  const names = Object.keys(fields);
  const rules: Record<string, PlannedRule> = {};
  if (names.length > 0 && graph) {
    const items = [];
    for (const [i, name] of names.entries()) {
      const parsed = parseFieldRule(fields[name], i + 1);
      if ("error" in parsed) {
        errors.push(`${where(`fields.${name}`)}: ${parsed.error.message}`);
        continue;
      }
      // A field takes the first tile's values unless it says all.
      if (!parsed.rule.all) parsed.rule.first = true;
      items.push({ type: "text" as const, line: i + 1, rule: parsed.rule });
    }
    const page: Page = {
      frontmatter: { model: indexGraph(graph).name, hideEmpty: false, repeats: "list", icons: false, view: "public" },
      intro: [],
      sections: [{ type: "section", line: 1, title: "", blocks: [{ type: "group", line: 1, title: "", attrs: {}, items }] }],
    };
    const result = plan(page, graph);
    for (const error of result.errors) {
      errors.push(`${where(`fields.${names[error.line - 1]}`)}: ${error.message.replace(/ \(line \d+\)/, "")}`);
    }
    const group = result.plan.sections[0].blocks[0];
    for (const item of group.type === "group" ? group.items : []) {
      if (item.type === "text") rules[names[item.line - 1]] = item.rule;
    }
  }

  const field = (use: string, name: string | undefined): PlannedRule | undefined => {
    if (name === undefined) return undefined;
    const rule = rules[name];
    if (!rule) {
      if (!(name in fields)) errors.push(`${where(use)}: "${name}" is not a field. Fields: ${names.join(", ") || "(none)"}`);
      return undefined;
    }
    const children = rule.field.children;
    if (children && STRING_USES.includes(use)) {
      errors.push(`${where(use)}: "${name}" names the nodegroup ${rule.field.alias}, which has no single value. Name one of its fields: ${children.map((child) => child.alias).join(", ")}`);
      return undefined;
    }
    return rule;
  };
  const named = (use: string, list: string[] | undefined) => {
    const out: Record<string, PlannedRule> = {};
    for (const name of list ?? []) {
      const rule = field(use, name);
      if (rule) out[name] = rule;
    }
    return out;
  };

  const resolved: GraphConfig = { text: textConfig(entry.text), filters: named("filters", entry.filters), files: (entry.files ?? []) as FileConfig[] };
  if (entry.text?.index) resolved.text.index = indexEntries(entry.text.index, (name) => field("text.index", name), where("text.index"), errors, resolved.text.characters);
  if (entry.card) {
    checkReserved(entry.card, where("card"), errors);
    resolved.card = named("card", entry.card);
  }
  resolved.geometry = field("geometry", entry.geometry);
  resolved.location = field("location", entry.location);
  resolved.registries = field("registries", entry.registries);
  resolved.designations = field("designations", entry.designations);
  if (entry.thumbnail) {
    const rule = field("thumbnail", entry.thumbnail.field);
    if (rule) resolved.thumbnail = { path: rule.field.path, identifier: entry.thumbnail.identifier };
  }
  if (entry.search && graph) planSearchFile(key, entry, graph, siteDir, errors, resolved);
  if (entry.template) resolved.template = entry.template;
  if (entry.slugPrefixes) resolved.slugPrefixes = entry.slugPrefixes;
  return resolved;
}

function indexEntries(index: string[], rule: (name: string) => PlannedRule | undefined, where: string, errors: string[], characters: number): IndexEntry[] {
  return index.map((entry) => {
    const pieces = placeholderPieces(entry);
    const parts = pieces.flatMap((piece, p) => (p % 2 === 0 ? (piece ? [piece] : []) : [rule(piece) ?? ""]));
    const rules = parts.filter((part): part is PlannedRule => typeof part !== "string");
    const looping = rules.filter((r) => loopAliases(r.field).length > 0);
    const shared = looping.length === 0 ? [] : loopAliases(looping[0].field).filter((alias) => looping.every((r) => loopAliases(r.field).includes(alias)));
    if (looping.length > 0 && shared.length === 0) {
      const names = looping.map((r) => `${r.field.alias} (in ${loopAliases(r.field).at(-1)})`).join(" and ");
      errors.push(`${where}: "${entry}" mixes fields from unrelated repeating branches: ${names}`);
    }
    return { source: entry, characters, parts, sharedLoop: shared.at(-1) };
  });
}

/**
 * Checks the site config and plans every graph's fields once, so no alias is expanded per record.
 * Throws with every problem found; a graph key that matches no model is skipped (assets.ts warns about it).
 */
export function loadGraphConfigs(
  config: PrebuildConfig,
  models: {[graphId: string]: {name: string}},
  readGraph: (name: string) => GraphJson | { graph: GraphJson[] },
  siteDir = ".",
): GraphConfigs {
  const errors = shapeErrors(config, siteDir);
  if (errors.length > 0) throw new Error(errors.join("\n"));

  const byGraphId = new Map<string, GraphConfig>();
  for (const [key, value] of Object.entries(config.graphs ?? {})) {
    if (key === "*") continue;
    const entry = value as GraphIndexConfig;
    const graphId = graphIdFor(key, models);
    if (!graphId) continue;
    const loaded = Object.keys(entry.fields ?? {}).length > 0 || entry.search ? readGraph(models[graphId].name) : undefined;
    const graph = loaded && "graph" in loaded ? loaded.graph[0] : loaded;
    byGraphId.set(graphId, planGraph(key, entry, graph, errors, siteDir));
  }
  if (errors.length > 0) throw new Error(errors.join("\n"));
  return { byGraphId, fallback: { text: textConfig(config.graphs?.["*"]?.text), filters: {}, files: [] } };
}

function texts(values: { text: string }[]): string {
  return values.map((value) => value.text).join(", ");
}

/** Tile ids at `alias` on the field's chain, in sortorder. */
export function tileIds(resource: PlanResource, field: ResolvedField, alias: string): string[] {
  const upTo = field.chain.slice(0, field.chain.findIndex((step) => step.alias === alias) + 1);
  const values = resource.$.wasmWrapper.getValuesAtPath(upTo.map((step) => step.alias).join(".")).getAllValues();
  const sorted = [...values].sort((a, b) => (a.sortorder ?? Number.MAX_SAFE_INTEGER) - (b.sortorder ?? Number.MAX_SAFE_INTEGER));
  return sorted.flatMap((value) => (value.tileId ? [value.tileId] : []));
}

/** The tile a `the first` rule reads, or undefined when the field does not repeat (or the rule says all). Null when there is no tile at all. */
export function firstTileId(resource: PlanResource, rule: PlannedRule): string | undefined | null {
  const loop = loopAliases(rule.field).at(-1);
  if (!rule.first || loop === undefined) return undefined;
  return tileIds(resource, rule.field, loop)[0] ?? null;
}

async function indexLines(resource: PlanResource, entry: IndexEntry): Promise<string[]> {
  const [only] = entry.parts;
  if (entry.parts.length === 1 && typeof only !== "string") {
    const values = await resolveField(resource, only);
    return Promise.all(values.map((value) => (value.kind === "markdown" ? plaintify.parse(value.text) : value.text)));
  }
  const rules = entry.parts.filter((part): part is PlannedRule => typeof part !== "string");
  const looping = rules.find((rule) => loopAliases(rule.field).length > 0);
  const tiles: (string | undefined)[] = entry.sharedLoop ? tileIds(resource, looping!.field, entry.sharedLoop) : [undefined];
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

/** The indexed text from `text.index`, joined with spaces. Warns when one entry alone is over 10x `characters`. */
export async function indexText(resource: PlanResource, index: IndexEntry[]): Promise<string> {
  const lines: string[] = [];
  for (const entry of index) {
    const entryLines = await indexLines(resource, entry);
    const length = entryLines.join(" ").length;
    if (length > entry.characters * 10) {
      const id = resource.$.resource.resourceinstance.resourceinstanceid;
      console.warn(`${id}: text.index entry "${entry.source}" gives ${length} characters, over 10x the ${entry.characters} allowed`);
    }
    lines.push(...entryLines);
  }
  return lines.join(" ");
}

/** A field's values as one string: joined with ", ", or for a nodegroup a JSON list with one object per tile. */
export async function fieldText(resource: PlanResource, rule: PlannedRule): Promise<string> {
  if (rule.field.children) return JSON.stringify(await resolveGroup(resource, rule));
  return texts(await resolveField(resource, rule));
}

function tableCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
}

/** A `### key` card value as markdown: its literal blocks, and a `| label | values |` row per item rendered; empty when it has rows and none has a value. */
export async function markdownText(resource: PlanResource, markdown: Plan): Promise<string> {
  const { blocks } = await renderSection(resource, markdown, markdown.sections[0]);
  let text = "";
  let rows = 0;
  for (const block of blocks) {
    if (block.type === "html") {
      text += block.html;
      continue;
    }
    for (const item of block.rows.flat()) {
      if (item.type !== "field") continue;
      text += `| ${tableCell(item.label)} | ${tableCell(texts(item.values))} |\n`;
      rows++;
    }
  }
  const planned = markdown.sections[0].blocks.some((block) => block.type === "group");
  return planned && rows === 0 ? "" : text.trim();
}

/** Card names to meta values, with `excerpt` under `rawContent`; empty values are left out. */
export async function cardValues(resource: PlanResource, card: Record<string, PlannedRule>, markdown: Record<string, Plan> = {}): Promise<Record<string, string>> {
  const meta: Record<string, string> = {};
  for (const [name, rule] of Object.entries(card)) {
    const text = await fieldText(resource, rule);
    if (text && text !== "[]") meta[name === "excerpt" ? "rawContent" : name] = text;
  }
  for (const [name, page] of Object.entries(markdown)) {
    const text = await markdownText(resource, page);
    if (text) meta[name === "excerpt" ? "rawContent" : name] = text;
  }
  return meta;
}

export type CardField = { name: string; type: "text" | "date" | "link" | "markdown" | "object"; nullable: boolean };

/** Over this mean size, in bytes of card values per record, the search index grows noticeably. */
export const CARD_BUDGET_BYTES = 2048;

/** The card fields of a graph with each one's type (`as` qualifier, markdown for excerpt and `### key` values, object for a nodegroup) and whether its node is optional in the graph. */
export function cardSchema(card: Record<string, PlannedRule>, graph: { nodes: { alias: string | null; isrequired?: boolean }[] }, markdown: Record<string, Plan> = {}): CardField[] {
  const fields: CardField[] = Object.entries(card).map(([name, rule]) => {
    const node = graph.nodes.find((candidate) => candidate.alias === rule.field.alias);
    const type = rule.field.children ? "object" : name === "excerpt" ? "markdown" : (rule.as ?? "text");
    return { name, type, nullable: !node?.isrequired };
  });
  for (const name of Object.keys(markdown)) fields.push({ name, type: "markdown", nullable: true });
  return fields;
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
