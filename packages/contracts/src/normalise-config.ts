import { brand } from './brand.js';
import { configDefaults, configShape, legacyAliases } from './generated/config-runtime.js';

type Json = Record<string, any>;

export interface NormalisedConfig {
  config: Json;
  unknownKeys: string[];
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Hugo lowercases keys and older config used snake_case, so compare with case and underscores ignored.
const squash = (key: string) => key.toLowerCase().replaceAll('_', '');

// Inside the site block the slug prefix is implied, so use_card_rendering means the same there as at the top level.
function alias(key: string): string | undefined {
  return legacyAliases[key.replace(brand.slug, '{slug}')] ?? legacyAliases[`{slug}.${key}`];
}

function dropNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (!isObject(value)) return value;
  const out: Json = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== null) out[key] = dropNulls(item);
  }
  return out;
}

// The second argument wins where both set a key.
function merge(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    out[key] = isObject(current) && isObject(value) ? merge(current, value) : value;
  }
  return out;
}

// Hugo params carry booleans as the strings "true" and "false".
const fromString = (value: unknown) => (value === 'true' ? true : value === 'false' ? false : value);

function nest(path: string, value: unknown): Json {
  if (path === '') return value as Json;
  return path.split('.').reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Json;
}

// Splits raw config into keys already canonical and keys that legacy names moved, each placed at its canonical path.
function splitLegacy(raw: Json): { canonical: Json; legacy: Json } {
  const canonical: Json = {};
  let legacy: Json = {};
  for (const [key, value] of Object.entries(raw)) {
    const lower = key.toLowerCase();
    if (lower === brand.slug && isObject(value)) {
      const rest: Json = {};
      for (const [name, item] of Object.entries(value)) {
        const target = alias(`${lower}.${name.toLowerCase()}`);
        if (target === undefined) rest[name] = item;
        else legacy = merge(legacy, nest(target, item));
      }
      if (Object.keys(rest).length > 0) canonical[key] = rest;
      continue;
    }
    const target = alias(lower);
    if (target === undefined) canonical[key] = value;
    else legacy = merge(legacy, nest(target, lower === 'default_show_full_asset' ? fromString(value) : value));
  }
  return { canonical, legacy };
}

// Gives each key its canonical spelling; a key the shape does not list is kept as written and recorded.
function restoreCase(value: unknown, shape: any, path: string, unknownKeys: string[]): unknown {
  if (Array.isArray(shape)) {
    if (!Array.isArray(value)) return value;
    return value.map((item, index) => restoreCase(item, shape[0], `${path}[${index}]`, unknownKeys));
  }
  if (shape === 0 || !isObject(value)) return value;
  const out: Json = {};
  for (const [key, item] of Object.entries(value)) {
    const name = Object.keys(shape).find((candidate) => squash(candidate) === squash(key));
    const here = path ? `${path}.${key}` : key;
    if (name === undefined) unknownKeys.push(here);
    out[name ?? key] = name === undefined ? item : restoreCase(item, shape[name], here, unknownKeys);
  }
  return out;
}

// A nested default applies only when its parent object is present.
function withDefaults(value: Json, defaults: Json): Json {
  const out: Json = { ...value };
  for (const [key, fallback] of Object.entries(defaults)) {
    if (isObject(fallback)) {
      if (isObject(out[key])) out[key] = withDefaults(out[key], fallback);
    } else if (out[key] === undefined) {
      out[key] = fallback;
    }
  }
  return out;
}

/** Maps legacy and Hugo-lowercased keys onto canonical ones and applies defaults; it checks key names only, never values. */
export function normaliseConfig(raw: unknown): NormalisedConfig {
  const { canonical, legacy } = splitLegacy(dropNulls(isObject(raw) ? raw : {}) as Json);
  const unknownKeys: string[] = [];
  const config = merge(
    restoreCase(legacy, configShape, '', unknownKeys) as Json,
    restoreCase(canonical, configShape, '', unknownKeys) as Json,
  );
  return { config: withDefaults(config, configDefaults), unknownKeys };
}
