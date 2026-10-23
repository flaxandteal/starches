import { readFileSync } from 'node:fs';
import { brand } from '@starches/contracts';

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

export interface BuiltTokens {
  css: string;
  tokens: Token[];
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

function readTier(tier: Tier): unknown {
  return JSON.parse(readFileSync(new URL(`./default/${tier}.json`, import.meta.url), 'utf8'));
}

function aliasTarget(value: string | number): string | null {
  const match = typeof value === 'string' ? /^\{([^{}]+)\}$/.exec(value) : null;
  return match ? match[1] : null;
}

function flatten(tier: Tier, node: unknown, trail: string[], out: Map<string, Raw>): void {
  const group = node as Record<string, unknown>;
  if ('$value' in group) {
    const path = trail.join('.');
    if (out.has(path)) throw new Error(`token ${path}: defined twice`);
    out.set(path, {
      tier,
      type: String(group.$type),
      value: group.$value as string | number,
      description: group.$description as string | undefined,
    });
    return;
  }
  for (const key of Object.keys(group).sort()) flatten(tier, group[key], [...trail, key], out);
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

/** Loads the default tiers, checks the tier rule and returns the `:root` CSS block and every token with its resolved value. */
export function buildTokens(source?: Partial<Record<Tier, unknown>>): BuiltTokens {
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
