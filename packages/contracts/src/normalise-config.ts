import { configDefaults, configShape } from './generated/config-runtime.js';

type Json = Record<string, any>;

export interface NormalisedConfig {
  config: Json;
  unknownKeys: string[];
  /** Deprecated keys the adapter migrated; absent when there were none. */
  warnings?: string[];
}

/** Top-level keys that moved under search or map: older sites still set them at the top level, and the page code still reads them there. */
export const movedKeys: Record<string, 'search' | 'map'> = {
  minSearchZoom: 'map',
  minSearchLength: 'search',
  allowSearchContext: 'search',
  maxMapPoints: 'map',
};

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Merges `over` into `base`, recursing into objects; `over` wins where both set a key. */
export function merge(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(over)) {
    out[key] = isObject(out[key]) && isObject(value) ? merge(out[key], value) : value;
  }
  return out;
}

/** The site config keys that reach a page: the runtime keys, without the build keys site.yaml keeps under them (map.presets, map.index, search.index, search.cards, theme.tokens). */
export function pageConfig(site: Json): Json {
  const page: Json = {};
  for (const [key, value] of Object.entries(site)) {
    if (!Object.hasOwn(configShape, key)) continue;
    const shape = configShape[key];
    if (!isObject(value) || !isObject(shape)) {
      page[key] = value;
      continue;
    }
    page[key] = {};
    for (const [name, item] of Object.entries(value)) {
      if (Object.hasOwn(shape, name)) page[key][name] = item;
    }
  }
  return page;
}

export function dropNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (!isObject(value)) return value;
  const out: Json = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== null) out[key] = dropNulls(item);
  }
  return out;
}

// Records each key the shape does not list, by its exact name.
function findUnknown(value: unknown, shape: any, path: string, unknownKeys: string[]) {
  if (Array.isArray(shape)) {
    if (Array.isArray(value)) value.forEach((item, index) => findUnknown(item, shape[0], `${path}[${index}]`, unknownKeys));
    return;
  }
  if (shape === 0 || !isObject(value)) return;
  for (const [key, item] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    if (Object.hasOwn(shape, key)) findUnknown(item, shape[key], here, unknownKeys);
    else unknownKeys.push(here);
  }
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

/** Applies defaults to canonical config and lists keys the shape does not know; it checks key names only, never values. */
export function normaliseConfig(raw: unknown): NormalisedConfig {
  const config = dropNulls(isObject(raw) ? raw : {}) as Json;
  const unknownKeys: string[] = [];
  findUnknown(config, configShape, '', unknownKeys);
  return { config: withDefaults(config, configDefaults), unknownKeys };
}
