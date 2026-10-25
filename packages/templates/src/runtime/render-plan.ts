import type { Html } from '../ast.js';
import type { Plan, PlannedField, PlannedGroup, PlannedRule, PlannedSection, PlannedText, ResolvedField } from '../plan.js';

export interface Value {
  text: string;
  kind: 'text' | 'date' | 'link' | 'markdown';
  href?: string;
  /** A site handler, looked up as `format:<handler>` when the value is drawn. */
  handler?: string;
  /** For a handler: the values of every field of the value's tile, keyed by alias. */
  tile?: Record<string, string>;
}

export interface RenderedField {
  type: 'field';
  label: string;
  values: Value[];
}

export interface RenderedText {
  type: 'text';
  values: Value[];
}

export type RenderedItem = RenderedField | RenderedText | Html;

export interface RenderedGroup {
  type: 'group';
  title: string;
  icon?: string;
  rows: RenderedItem[][];
}

export interface RenderedSection {
  title: string;
  blocks: (RenderedGroup | Html)[];
}

export interface RenderedPage {
  title: Value[];
  intro: Html[];
  sections: RenderedSection[];
}

/** The parts of an Alizarin resource view model that the renderer calls. */
export interface PlanResource {
  $: {
    getValuesAtPath(path: string, tileId?: string): Iterable<unknown>;
    wasmWrapper: {
      getValuesAtPath(path: string, tileId?: string): { getAllValues(): { tileId?: string; sortorder?: number }[] };
    };
  };
}

interface Tile {
  tileId: string | undefined;
}

interface Context {
  resource: PlanResource;
  cache: Map<string, Promise<Value[]>>;
  tiles: Map<string, Tile[]>;
}

type Rule = PlannedRule;
type Rowed = PlannedField | PlannedText;

const NO_TILE: Tile[] = [{ tileId: undefined }];

function newContext(resource: PlanResource): Context {
  return { resource, cache: new Map(), tiles: new Map() };
}

function loopPath(field: ResolvedField): string | undefined {
  let last = -1;
  field.chain.forEach((step, i) => {
    if (step.loop) last = i;
  });
  if (last < 0) return undefined;
  return field.chain
    .slice(0, last + 1)
    .map((step) => step.alias)
    .join('.');
}

/** The tiles of a field's deepest repeating node in `sortorder`, or one tile-less entry if it does not repeat. */
function tilesOf(ctx: Context, field: ResolvedField): Tile[] {
  const path = loopPath(field);
  if (path === undefined) return NO_TILE;
  let tiles = ctx.tiles.get(path);
  if (!tiles) {
    const all = ctx.resource.$.wasmWrapper.getValuesAtPath(path).getAllValues();
    const sorted = [...all].sort((a, b) => (a.sortorder ?? Number.MAX_SAFE_INTEGER) - (b.sortorder ?? Number.MAX_SAFE_INTEGER));
    tiles = sorted.map((value) => ({ tileId: value.tileId }));
    ctx.tiles.set(path, tiles);
  }
  return tiles;
}

async function toValues(item: any, field: ResolvedField, as: Rule['as']): Promise<Value[]> {
  if (item === null || item === undefined) return [];
  if (Array.isArray(item)) {
    const nested = await Promise.all(item.map(async (entry) => toValues(await entry, field, as)));
    return nested.flat();
  }
  const isResource = field.datatype.startsWith('resource-instance');
  let text: string;
  if (as === 'coordinates') {
    text = pointToCoords(typeof item.forJson === 'function' ? await item.forJson() : item);
  } else if (isResource) {
    const json = await item.forJson(false);
    text = json.title || json.type || 'Resource';
  } else if (field.datatype === 'date' && typeof item.toISOString === 'function') {
    text = item.toISOString();
  } else {
    text = String(item);
  }
  if (text === '') return [];

  if (as === 'markdown') return [{ text, kind: 'markdown' }];
  if (as === 'link') {
    const href = isResource ? await slugHref(item) : typeof item.href === 'function' ? item.href() : undefined;
    return [href ? { text, kind: 'link', href } : { text, kind: 'link' }];
  }
  return [{ text, kind: as === 'date' || field.datatype === 'date' ? 'date' : 'text' }];
}

/** A GeoJSON point as `lat, lng` to 8 places, as the Handlebars `pointToCoords` helper gave; anything else is empty. */
function pointToCoords(point: any): string {
  if (point?.features?.[0]?.geometry?.coordinates) {
    const coords = point.features[0].geometry.coordinates;
    if (typeof coords[0] === 'number') {
      return coords.map((c: number) => c.toFixed(8)).reverse().join(', ');
    }
  }
  return '';
}

async function slugHref(item: any): Promise<string | undefined> {
  const slug = await item.getSlug?.();
  return slug ? `?slug=${slug}` : undefined;
}

/** Walks a property path on a value, awaiting each step; `*` maps over an array and flattens the results. */
export async function walkProperties(value: any, segments: string[]): Promise<any> {
  value = await value;
  if (value === null || value === undefined || segments.length === 0) return value;
  const [segment, ...rest] = segments;
  if (segment === '*') {
    return Array.isArray(value) ? (await Promise.all(value.map((item) => walkProperties(item, rest)))).flat() : walkProperties(value, rest);
  }
  return walkProperties(value[segment], rest);
}

function propertyValues(walked: unknown): Value[] {
  const found = Array.isArray(walked) ? walked : [walked];
  return found.filter((value) => value !== null && value !== undefined).map((value) => ({ text: String(value), kind: 'text' }));
}

function valuesIn(ctx: Context, field: ResolvedField, as: Rule['as'], tile: Tile, then?: string): Promise<Value[]> {
  const key = `${field.path}|${tile.tileId}|${as}|${then}`;
  let values = ctx.cache.get(key);
  if (!values) {
    values = (async () => {
      const found: Value[] = [];
      for (const item of ctx.resource.$.getValuesAtPath(field.path, tile.tileId)) {
        if (then === undefined) found.push(...(await toValues(await item, field, as)));
        else found.push(...propertyValues(await walkProperties(item, ['*', ...then.split('.')])));
      }
      return found;
    })();
    ctx.cache.set(key, values);
  }
  return values;
}

/** Each field's values in one tile, joined by ", " and keyed by alias. */
async function tileRow(ctx: Context, fields: ResolvedField[], tile: Tile): Promise<Record<string, string>> {
  const row: Record<string, string> = {};
  for (const field of fields) {
    row[field.alias] = (await valuesIn(ctx, field, undefined, tile)).map((value) => value.text).join(', ');
  }
  return row;
}

/** A joined value in one tile: each field's values joined by ", " between the literal text, or none when every field is empty. */
async function joinedIn(ctx: Context, parts: (string | ResolvedField)[], tile: Tile): Promise<Value[]> {
  let text = '';
  let anyValue = false;
  for (const part of parts) {
    if (typeof part === 'string') {
      text += part;
      continue;
    }
    const found = (await valuesIn(ctx, part, undefined, tile)).map((value) => value.text).join(', ');
    anyValue ||= found !== '';
    text += found;
  }
  return anyValue ? [{ text, kind: 'text' }] : [];
}

/** A rule's values in one tile: joined if it is a joined value, and marked with the site handler if it names one. */
async function ruleValues(ctx: Context, rule: Rule, tile: Tile): Promise<Value[]> {
  const values = rule.parts ? await joinedIn(ctx, rule.parts, tile) : await valuesIn(ctx, rule.field, rule.as, tile, rule.then);
  if (!rule.tileFields || values.length === 0) return values;
  const row = await tileRow(ctx, rule.tileFields, tile);
  return values.map((value) => ({ ...value, handler: rule.as, tile: row }));
}

async function labelIn(ctx: Context, item: Rowed, tile: Tile): Promise<string> {
  const label = (await valuesIn(ctx, item.rule.labelField!, undefined, tile)).map((value) => value.text).join(', ');
  return label || (item.type === 'field' ? item.label : '');
}

async function matchesWhere(ctx: Context, rule: Rule, tile: Tile): Promise<boolean> {
  const values = await valuesIn(ctx, rule.whereField!, undefined, tile);
  return values.some((value) => value.text === rule.where!.value);
}

/** The tiles a field uses: `the rest` drops those in `taken`, `where` keeps the matching ones, `else the first` falls back to the first, and `the first` keeps one. */
async function selectTiles(ctx: Context, rule: Rule, tiles: Tile[], taken: Tile[]): Promise<Tile[]> {
  let chosen = tiles;
  if (rule.rest) chosen = tiles.filter((tile) => !taken.some((used) => used.tileId === tile.tileId));
  if (rule.where) {
    const kept: Tile[] = [];
    for (const tile of chosen) {
      if (await matchesWhere(ctx, rule, tile)) kept.push(tile);
    }
    chosen = kept.length === 0 && rule.elseFirst ? chosen.slice(0, 1) : kept;
  }
  return rule.first ? chosen.slice(0, 1) : chosen;
}

async function valuesOver(ctx: Context, rule: Rule, tiles: Tile[]): Promise<Value[]> {
  const found = await Promise.all(tiles.map((tile) => ruleValues(ctx, rule, tile)));
  return found.flat();
}

/** The values of one planned field: those of `tileId` if given, otherwise those of every tile its `where` and `the rest` select. */
export async function resolveField(resource: PlanResource, rule: PlannedRule, tileId?: string): Promise<Value[]> {
  const ctx = newContext(resource);
  if (tileId !== undefined) return ruleValues(ctx, rule, { tileId });
  const tiles = await selectTiles(ctx, rule, tilesOf(ctx, rule.field), []);
  return valuesOver(ctx, rule, tiles);
}

/** For a rule that names a nodegroup: one object per selected tile, keyed by child alias, with each child's values joined by ", ". */
export async function resolveGroup(resource: PlanResource, rule: PlannedRule): Promise<Record<string, string>[]> {
  const ctx = newContext(resource);
  const rows: Record<string, string>[] = [];
  for (const tile of await selectTiles(ctx, rule, tilesOf(ctx, rule.field), [])) {
    rows.push(await tileRow(ctx, rule.field.children ?? [], tile));
  }
  return rows;
}

function toItem(item: Rowed, values: Value[], label = item.type === 'field' ? item.label : ''): RenderedItem {
  return item.type === 'field' ? { type: 'field', label, values } : { type: 'text', values };
}

/** A `label from` field: one item per tile, each labelled from that tile, or one empty item when no tile is selected. */
async function labelledItems(ctx: Context, item: Rowed, tiles: Tile[]): Promise<RenderedItem[]> {
  if (tiles.length === 0) return [toItem(item, [])];
  const items: RenderedItem[] = [];
  for (const tile of tiles) items.push(toItem(item, await ruleValues(ctx, item.rule, tile), await labelIn(ctx, item, tile)));
  return items;
}

async function renderGroup(ctx: Context, group: PlannedGroup): Promise<RenderedGroup> {
  const ruled = group.items.filter((item): item is Rowed => item.type !== 'html');
  const selected = new Map<Rowed, Tile[]>();
  let previous: Tile[] | undefined;
  for (const item of ruled) {
    const tiles = tilesOf(ctx, item.rule.field);
    previous = await selectTiles(ctx, item.rule, tiles, previous ?? tiles.slice(0, 1));
    selected.set(item, previous);
  }

  const itemsFor = async (tilesFor: (item: Rowed) => Tile[]): Promise<RenderedItem[]> => {
    const row: RenderedItem[] = [];
    for (const item of group.items) {
      if (item.type === 'html') row.push(item);
      else if (item.rule.labelField) row.push(...(await labelledItems(ctx, item, tilesFor(item))));
      else row.push(toItem(item, await valuesOver(ctx, item.rule, tilesFor(item))));
    }
    return row;
  };

  const rows: RenderedItem[][] = [];
  if (group.repeats === 'rows' && group.repeatsOn !== undefined) {
    for (const tile of tilesOf(ctx, ruled[0].rule.field)) {
      rows.push(await itemsFor((item) => (selected.get(item)!.some((used) => used.tileId === tile.tileId) ? [tile] : [])));
    }
  }
  if (rows.length === 0) {
    rows.push(await itemsFor((item) => (group.repeats === 'first' ? selected.get(item)!.slice(0, 1) : selected.get(item)!)));
  }

  const rendered: RenderedGroup = { type: 'group', title: group.title, rows };
  if (group.icon) rendered.icon = group.icon;
  return rendered;
}

function hasValues(row: RenderedItem[]): boolean {
  return row.some((item) => item.type !== 'html' && item.values.length > 0);
}

/** Renders one section of a plan: only the planned fields are resolved, with repeats and filters applied per tile. */
export async function renderSection(resource: PlanResource, plan: Plan, section: PlannedSection): Promise<RenderedSection> {
  const ctx = newContext(resource);
  const blocks: RenderedSection['blocks'] = [];
  for (const block of section.blocks) {
    if (block.type === 'html') {
      blocks.push(block);
      continue;
    }
    const group = await renderGroup(ctx, block);
    if (plan.hideEmpty) {
      group.rows = group.rows
        .filter(hasValues)
        .map((row) => row.filter((item) => item.type === 'html' || item.values.length > 0));
      if (group.rows.length === 0) continue;
    }
    blocks.push(group);
  }
  return { title: section.title, blocks };
}

/** Resolves the fields a compiled plan names on a loaded resource and returns them as plain data, with no HTML. */
export async function renderPlan(resource: PlanResource, plan: Plan): Promise<RenderedPage> {
  const title = plan.title ? await resolveField(resource, plan.title) : [];
  const sections: RenderedSection[] = [];
  for (const section of plan.sections) {
    const rendered = await renderSection(resource, plan, section);
    if (!plan.hideEmpty || rendered.blocks.length > 0) sections.push(rendered);
  }
  return { title, intro: plan.intro, sections };
}
