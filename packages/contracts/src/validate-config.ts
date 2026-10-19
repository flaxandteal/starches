import { brand } from './brand.js';
import { basemapPresets, defaultBasemapPreset } from './basemap-presets.js';
import validate from './generated/config-validate.js';
import { configSchema } from './generated/schemas.js';
import type { BasemapDefinition, Config } from './generated/types.js';

type Json = Record<string, unknown>;
type Schema = Record<string, any>;

export interface ConfigResult {
  config: Config;
  errors: string[];
  warnings: string[];
}

const schema: Schema = configSchema;
const aliases = schema['x-legacyAliases'] as Record<string, string>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Hugo lowercases keys and older config used snake_case, so compare with case and underscores ignored.
const squash = (key: string) => key.toLowerCase().replaceAll('_', '');

function alias(key: string): string | undefined {
  return aliases[key.replace(brand.slug, '{slug}')];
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

const deref = (node: Schema): Schema => {
  if (!node.$ref) return node;
  return node.$ref.replace('#/', '').split('/').reduce((at: Schema, part: string) => at[part], schema);
};

// A property can be declared on the schema itself or in the then-branch of a type-specific rule.
function declaredProperties(node: Schema): Schema {
  const found: Schema = {};
  const branches = [node, node.then, ...(node.allOf ?? []).map((rule: Schema) => rule.then)];
  for (const branch of branches) {
    if (branch) Object.assign(found, deref(branch).properties);
  }
  return found;
}

function restoreCase(value: unknown, node: Schema): unknown {
  const here = deref(node);
  if (Array.isArray(value)) return here.items ? value.map((item) => restoreCase(item, here.items)) : value;
  if (!isObject(value)) return value;
  const declared = declaredProperties(here);
  if (Object.keys(declared).length === 0) return value;
  const out: Json = {};
  for (const [key, item] of Object.entries(value)) {
    const name = Object.keys(declared).find((candidate) => squash(candidate) === squash(key));
    out[name ?? key] = name ? restoreCase(item, declared[name]) : item;
  }
  return out;
}

function normalizeConfig(raw: Json): Json {
  const { canonical, legacy } = splitLegacy(dropNulls(raw) as Json);
  return merge(restoreCase(legacy, schema) as Json, restoreCase(canonical, schema) as Json);
}

function formatPath(instancePath: string): string {
  return instancePath
    .split('/')
    .slice(1)
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((path, part) => (/^\d+$/.test(part) ? `${path}[${part}]` : path ? `${path}.${part}` : part), '');
}

function formatErrors(): string[] {
  const out: string[] = [];
  for (const error of validate.errors ?? []) {
    const path = formatPath(error.instancePath);
    const at = (key: string) => (path ? `${path}.${key}` : key);
    if (error.keyword === 'if') continue;
    if (error.keyword === 'required') out.push(`${at(error.params.missingProperty)}: required`);
    else if (error.keyword === 'additionalProperties') out.push(`${at(error.params.additionalProperty)}: unknown key`);
    else if (error.keyword === 'enum') out.push(`${path}: ${JSON.stringify(error.data)} is not one of ${error.params.allowedValues.join(', ')}`);
    else out.push(`${path || '(root)'}: ${error.message}`);
  }
  return out;
}

// Replaces preset ids with their definitions; an unknown id is an error.
function resolveBasemaps(entries: unknown[], errors: string[]): BasemapDefinition[] {
  const resolved: BasemapDefinition[] = [];
  entries.forEach((entry, index) => {
    if (typeof entry !== 'string') {
      resolved.push(entry as BasemapDefinition);
    } else if (basemapPresets[entry]) {
      resolved.push(basemapPresets[entry]);
    } else {
      errors.push(`map.basemaps[${index}]: unknown preset ${JSON.stringify(entry)}, expected one of ${Object.keys(basemapPresets).join(', ')}`);
    }
  });
  return resolved;
}

/** Turns raw config, as Hugo emits it, into canonical config with defaults applied and basemap presets resolved. */
export function validateConfig(raw: unknown): ConfigResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const config = normalizeConfig(isObject(raw) ? raw : {});
  if (!validate(config)) errors.push(...formatErrors());

  const map = (isObject(config.map) ? config.map : (config.map = {})) as Json;
  const entries = Array.isArray(map.basemaps) ? map.basemaps : [defaultBasemapPreset];
  const basemaps = resolveBasemaps(entries, errors);
  map.basemaps = basemaps;

  const ids = basemaps.map((basemap) => basemap.id);
  if (map.defaultBasemap === undefined) {
    map.defaultBasemap = ids[0];
  } else if (!ids.includes(map.defaultBasemap as string)) {
    errors.push(`map.defaultBasemap: ${JSON.stringify(map.defaultBasemap)} is not one of ${ids.join(', ')}`);
  }

  const overlays = Array.isArray(map.overlays) ? (map.overlays as Json[]) : [];
  overlays.forEach((overlay, index) => {
    const overlayConfig = isObject(overlay) && isObject(overlay.config) ? overlay.config : {};
    if (!overlayConfig.attribution) warnings.push(`map.overlays[${index}].config.attribution: missing, credit the source of this overlay`);
  });

  return { config: config as unknown as Config, errors, warnings };
}
