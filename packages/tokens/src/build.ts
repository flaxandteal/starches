import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { brand } from '@starches/contracts';
import { closest } from '@starches/templates';
import { checkTheme, type Pair, type PairResult } from './contrast.js';

export type Tier = 'primitive' | 'semantic' | 'component';

export interface Token {
  path: string;
  name: string;
  tier: Tier;
  type: string;
  /** The value with every alias followed. */
  value: string | number;
  /** The path this token aliases, if it is an alias. */
  alias?: string;
  description?: string;
}

export interface BuiltTheme {
  /** A complete `:root` block: the default theme with this theme's semantic overrides resolved. */
  css: string;
  contrast: PairResult[];
}

export interface BuiltTokens {
  css: string;
  tokens: Token[];
  /** Every theme, `default` first, then the others by name. */
  themes: Record<string, BuiltTheme>;
}

export interface TokenSource extends Partial<Record<Tier, unknown>> {
  /** Semantic overrides by theme name. */
  themes?: Record<string, unknown>;
  pairs?: Pair[];
}

// Each tier may alias only the tier named here (primitives alias nothing).
const ALIASES_TO: Record<Tier, Tier | null> = { primitive: null, semantic: 'primitive', component: 'semantic' };
const TIERS = Object.keys(ALIASES_TO) as Tier[];

interface Raw {
  tier: Tier;
  type: string;
  value: string | number;
  description?: string;
}

// The token files sit beside this file as source; inside the bundled CLI (packages/cli/dist) they are two levels up in tokens/src.
const SRC = existsSync(new URL('./default/', import.meta.url)) ? new URL('./', import.meta.url) : new URL('../../tokens/src/', import.meta.url);

function readTier(tier: Tier): unknown {
  return readJson(`./default/${tier}.json`);
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, SRC), 'utf8'));
}

function readThemes(): Record<string, unknown> {
  const themes: Record<string, unknown> = {};
  for (const entry of readdirSync(SRC, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== 'default') themes[entry.name] = readJson(`./${entry.name}/semantic.json`);
  }
  return themes;
}

function aliasTarget(value: string | number): string | null {
  const match = typeof value === 'string' ? /^\{([^{}]+)\}$/.exec(value) : null;
  return match ? match[1] : null;
}

// With `defaults`, reads a site override: a bare value or a missing `$type` takes the default token's type.
function flatten(tier: Tier, node: unknown, trail: string[], out: Map<string, Raw>, defaults?: Map<string, Raw>): void {
  const isLeaf = typeof node !== 'object' || node === null;
  const group = node as Record<string, unknown>;
  if (defaults && isLeaf) {
    const path = trail.join('.');
    out.set(path, { tier, type: String(defaults.get(path)?.type), value: node as string | number });
    return;
  }
  if ('$value' in group) {
    const path = trail.join('.');
    if (out.has(path)) throw new Error(`token ${path}: defined twice`);
    const type = group.$type ?? defaults?.get(path)?.type;
    out.set(path, {
      tier,
      type: String(type),
      value: group.$value as string | number,
      description: group.$description as string | undefined,
    });
    return;
  }
  for (const key of Object.keys(group).sort()) flatten(tier, group[key], [...trail, key], out, defaults);
}

function resolve(path: string, raw: Map<string, Raw>, trail: string[] = []): string | number {
  if (trail.includes(path)) throw new Error(`token ${trail[0]}: alias cycle ${[...trail, path].join(' -> ')}`);
  const token = raw.get(path) as Raw;
  const target = aliasTarget(token.value);
  return target === null ? token.value : resolve(target, raw, [...trail, path]);
}

function cssName(path: string): string {
  return `${brand.cssPrefix}-${path.replaceAll('.', '-')}`;
}

function emit(raw: Map<string, Raw>): { css: string; tokens: Token[] } {
  const tokens: Token[] = [...raw.entries()]
    .map(([path, token]) => {
      const alias = aliasTarget(token.value) ?? undefined;
      const built: Token = { path, name: cssName(path), tier: token.tier, type: token.type, value: resolve(path, raw) };
      if (alias) built.alias = alias;
      if (token.description) built.description = token.description;
      return built;
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const lines = tokens.map((t) => `  ${t.name}: ${t.alias ? `var(${cssName(t.alias)})` : t.value};`);
  return { css: `:root {\n${lines.join('\n')}\n}\n`, tokens };
}

function applyTheme(name: string, raw: Map<string, Raw>, tree: unknown): Map<string, Raw> {
  const overrides = new Map<string, Raw>();
  flatten('semantic', tree, [], overrides, raw);
  const themed = new Map(raw);
  for (const [path, override] of overrides) {
    const base = raw.get(path);
    if (!base && [...raw.keys()].some((key) => key.startsWith(`${path}.`))) {
      throw new Error(`theme ${name}: ${path} is a group, not a token; override the tokens inside it`);
    }
    if (!base) {
      const near = closest(path, [...raw.keys()].filter((key) => raw.get(key)?.tier === 'semantic'));
      throw new Error(`theme ${name}: ${path} is not a token${near ? `; did you mean ${near}?` : ''}`);
    }
    if (base.tier !== 'semantic') {
      throw new Error(
        `theme ${name}: ${path} is not a semantic token; a theme overrides semantic tokens only, because a theme that edits primitives or components breaks the tier rule and the contrast proof`,
      );
    }
    if (override.type !== base.type) throw new Error(`theme ${name}: ${path} is a ${override.type} but the default is a ${base.type}`);
    const target = aliasTarget(override.value);
    if (target !== null && raw.get(target)?.tier !== 'primitive') throw new Error(`theme ${name}: ${path} must alias a primitive token or hold a literal`);
    themed.set(path, override);
  }
  return themed;
}

function buildThemeCss(raw: Map<string, Raw>, pairs: Pair[]): BuiltTheme & { tokens: Token[] } {
  const { css, tokens } = emit(raw);
  const values = Object.fromEntries(tokens.map((t) => [t.path, t.value]));
  return { css, tokens, contrast: checkTheme(values, pairs) };
}

function loadRaw(source?: TokenSource): Map<string, Raw> {
  const raw = new Map<string, Raw>();
  for (const tier of TIERS) flatten(tier, source?.[tier] ?? readTier(tier), [], raw);

  const names = new Map<string, string>();
  for (const [path, token] of raw) {
    const name = cssName(path);
    const clash = names.get(name);
    if (clash) throw new Error(`token ${path}: same property name as ${clash}`);
    names.set(name, path);

    const target = aliasTarget(token.value);
    if (target !== null && !raw.has(target)) throw new Error(`token ${path}: alias ${target} does not exist`);
  }
  for (const path of raw.keys()) resolve(path, raw);

  for (const [path, token] of raw) {
    const target = aliasTarget(token.value);
    if (target === null) {
      if (token.tier !== 'primitive') throw new Error(`token ${path}: a ${token.tier} token must alias a ${ALIASES_TO[token.tier]} token`);
      continue;
    }
    const to = raw.get(target) as Raw;
    if (ALIASES_TO[token.tier] === null) throw new Error(`token ${path}: a primitive token must hold a literal value`);
    if (to.tier !== ALIASES_TO[token.tier]) {
      throw new Error(`token ${path}: a ${token.tier} token must alias a ${ALIASES_TO[token.tier]} token, but ${target} is a ${to.tier} token`);
    }
  }

  return raw;
}

/** Loads the default tiers and themes, checks the tier rule and contrast, and returns each theme's `:root` CSS and the default theme's tokens with resolved values. */
export function buildTokens(source?: TokenSource): BuiltTokens {
  const raw = loadRaw(source);
  const pairs = source?.pairs ?? (readJson('./contrast-pairs.json') as Pair[]);
  const base = buildThemeCss(raw, pairs);
  const themes: Record<string, BuiltTheme> = { default: base };
  for (const [name, tree] of Object.entries(source?.themes ?? readThemes())) {
    themes[name] = buildThemeCss(applyTheme(name, raw, tree), pairs);
  }

  const failures = Object.entries(themes).flatMap(([name, theme]) =>
    theme.contrast.filter((pair) => pair.problem).map((pair) => `theme ${name}: ${pair.problem}`),
  );
  if (failures.length) throw new Error(`contrast check failed:\n${failures.join('\n')}`);
  return { css: base.css, tokens: base.tokens, themes };
}

/** The named built-in theme with a site's semantic overrides on top: its `:root` CSS and the contrast problems, which are not thrown. */
export function buildTheme(name: string, overrides?: unknown): { css: string; failures: string[] } {
  const raw = loadRaw();
  const themes = readThemes();
  if (name !== 'default' && !(name in themes)) {
    const near = closest(name, ['default', ...Object.keys(themes)]);
    throw new Error(`unknown theme "${name}"${near ? `; did you mean "${near}"?` : ''}`);
  }
  let tokens = name === 'default' ? raw : applyTheme(name, raw, themes[name]);
  if (overrides) tokens = applyTheme(name, tokens, overrides);
  const { css, contrast } = buildThemeCss(tokens, readJson('./contrast-pairs.json') as Pair[]);
  return { css, failures: contrast.filter((pair) => pair.problem).map((pair) => `theme ${name}: ${pair.problem}`) };
}
