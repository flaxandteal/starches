import type { Html, Repeats } from '../ast.js';
import type { Plan, PlannedField, PlannedGroup, PlannedRule, PlannedSection, PlannedText, ResolvedField } from '../plan.js';

export interface Value {
  text: string;
  kind: 'text' | 'date' | 'link' | 'markdown';
  href?: string;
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
  if (isResource) {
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

async function slugHref(item: any): Promise<string | undefined> {
  const slug = await item.getSlug?.();
  return slug ? `?slug=${slug}` : undefined;
}

function valuesIn(ctx: Context, field: ResolvedField, as: Rule['as'], tile: Tile): Promise<Value[]> {
  const key = `${field.path}|${tile.tileId}|${as}`;
  let values = ctx.cache.get(key);
  if (!values) {
    values = (async () => {
      const found: Value[] = [];
      for (const item of ctx.resource.$.getValuesAtPath(field.path, tile.tileId)) {
        found.push(...(await toValues(await item, field, as)));
      }
      return found;
    })();
    ctx.cache.set(key, values);
  }
  return values;
}

async function matchesWhere(ctx: Context, rule: Rule, tile: Tile): Promise<boolean> {
  const values = await valuesIn(ctx, rule.whereField!, undefined, tile);
  return values.some((value) => value.text === rule.where!.value);
}

/** The tiles a field uses: `the rest` drops those in `taken`, `where` keeps the matching ones, `else the first` falls back to the first. */
async function selectTiles(ctx: Context, rule: Rule, tiles: Tile[], taken: Tile[]): Promise<Tile[]> {
  let chosen = tiles;
  if (rule.rest) chosen = tiles.filter((tile) => !taken.some((used) => used.tileId === tile.tileId));
  if (!rule.where) return chosen;
  const kept: Tile[] = [];
  for (const tile of chosen) {
    if (await matchesWhere(ctx, rule, tile)) kept.push(tile);
  }
  if (kept.length === 0 && rule.elseFirst) return chosen.slice(0, 1);
  return kept;
}

async function valuesOver(ctx: Context, rule: Rule, tiles: Tile[], repeats: Repeats): Promise<Value[]> {
  const used = repeats === 'first' ? tiles.slice(0, 1) : tiles;
  const found = await Promise.all(used.map((tile) => valuesIn(ctx, rule.field, rule.as, tile)));
  return found.flat();
}

/** The values of one planned field: those of `tileId` if given, otherwise those of every tile its `where` and `the rest` select. */
export async function resolveField(resource: PlanResource, rule: PlannedRule, tileId?: string): Promise<Value[]> {
  const ctx = newContext(resource);
  if (tileId !== undefined) return valuesIn(ctx, rule.field, rule.as, { tileId });
  const tiles = await selectTiles(ctx, rule, tilesOf(ctx, rule.field), []);
  return valuesOver(ctx, rule, tiles, 'list');
}

function toItem(item: Rowed, values: Value[]): RenderedItem {
  return item.type === 'field' ? { type: 'field', label: item.label, values } : { type: 'text', values };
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

  const itemsFor = async (pick: (item: Rowed) => Promise<Value[]>): Promise<RenderedItem[]> => {
    const row: RenderedItem[] = [];
    for (const item of group.items) {
      row.push(item.type === 'html' ? item : toItem(item, await pick(item)));
    }
    return row;
  };

  const rows: RenderedItem[][] = [];
  if (group.repeats === 'rows' && group.repeatsOn !== undefined) {
    for (const tile of tilesOf(ctx, ruled[0].rule.field)) {
      rows.push(
        await itemsFor(async (item) => {
          const uses = selected.get(item)!.some((used) => used.tileId === tile.tileId);
          return uses ? valuesIn(ctx, item.rule.field, item.rule.as, tile) : [];
        })
      );
    }
  }
  if (rows.length === 0) {
    rows.push(await itemsFor((item) => valuesOver(ctx, item.rule, selected.get(item)!, group.repeats)));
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
