import { brand } from '@starches/contracts/brand';
import { configDefaults, configShape } from '@starches/contracts/generated/config-runtime';
import { dropNulls, isObject, movedKeys, normaliseConfig, type NormalisedConfig } from '@starches/contracts/normalise-config';
import legacyAliases from './legacy-aliases.json';

type Json = Record<string, any>;

// Hugo lowercases keys and older config used snake_case, so compare with case and underscores ignored.
const squash = (key: string) => key.toLowerCase().replaceAll('_', '');

// Inside the site block the slug prefix is implied, so use_card_rendering means the same there as at the top level.
function alias(key: string): string | undefined {
  const aliases: Record<string, string> = legacyAliases;
  return aliases[key.replace(brand.slug, '{slug}')] ?? aliases[`{slug}.${key}`];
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
    if (target === '' && isObject(value)) {
      // The keys of the old <slug>_config block are top-level keys, so they take the same aliases, under any set outside it.
      const inner = splitLegacy(value);
      legacy = merge(merge(inner.legacy, inner.canonical), legacy);
      continue;
    }
    if (target === undefined) canonical[key] = value;
    else legacy = merge(legacy, nest(target, lower === 'default_show_full_asset' ? fromString(value) : value));
  }
  return { canonical, legacy };
}

// Gives each key its canonical spelling; a key the shape does not list is kept as written.
function restoreCase(value: unknown, shape: any): unknown {
  if (Array.isArray(shape)) {
    if (!Array.isArray(value)) return value;
    return value.map((item) => restoreCase(item, shape[0]));
  }
  if (shape === 0 || !isObject(value)) return value;
  const out: Json = {};
  for (const [key, item] of Object.entries(value)) {
    const name = Object.keys(shape).find((candidate) => squash(candidate) === squash(key));
    out[name ?? key] = name === undefined ? item : restoreCase(item, shape[name]);
  }
  return out;
}

// Top-level keys that became map features; true switches the feature on, false was already the default.
const retiredKeys: Record<string, string> = {
  showGeolocateControl: 'geolocate',
  changeMapLayerOnZoom: 'layerOnZoom',
};

function migrateRetiredKeys(config: Json): string[] {
  const warnings: string[] = [];
  for (const [key, feature] of Object.entries(retiredKeys)) {
    const written = Object.keys(config).find((candidate) => squash(candidate) === squash(key));
    if (written === undefined) continue;
    const on = fromString(config[written]) === true;
    delete config[written];
    warnings.push(`${key}: deprecated, use map.features.${feature}: {}`);
    if (!on) continue;
    const map: Json = isObject(config.map) ? config.map : (config.map = {});
    map.features = { ...(map.features ?? configDefaults.map.features), [feature]: {} };
  }
  return warnings;
}

/** Maps Hugo's lowercased keys, the legacy snake_case names and "true"/"false" strings onto canonical config, then applies defaults. */
export function normaliseHugoConfig(raw: unknown): NormalisedConfig {
  const { canonical, legacy } = splitLegacy(dropNulls(isObject(raw) ? raw : {}) as Json);
  const merged = merge(restoreCase(legacy, configShape) as Json, restoreCase(canonical, configShape) as Json);
  const warnings = migrateRetiredKeys(merged);
  const result = normaliseConfig(merged);
  return warnings.length > 0 ? { ...result, warnings } : result;
}

/** normaliseHugoConfig for the page, which still reads the keys that moved under search and map at the top level. */
function normalisePageConfig(raw: unknown): NormalisedConfig {
  const result = normaliseHugoConfig(raw);
  for (const [key, parent] of Object.entries(movedKeys)) {
    result.config[key] = result.config[parent]?.[key] ?? configDefaults[parent][key];
  }
  return result;
}

export { normalisePageConfig as normaliseConfig };
