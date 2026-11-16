import { basemapPresets, defaultBasemapPreset } from './basemap-presets.js';
import validate from './generated/config-validate.js';
import { normaliseConfig } from './normalise-config.js';
import { configSchema } from './generated/schemas.js';
import type { BasemapDefinition, Config } from './generated/types.js';

type Json = Record<string, unknown>;

export interface ConfigResult {
  config: Config;
  errors: string[];
  warnings: string[];
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function formatPath(instancePath: string): string {
  return instancePath
    .split('/')
    .slice(1)
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((path, part) => (/^\d+$/.test(part) ? `${path}[${part}]` : path ? `${path}.${part}` : part), '');
}

function valueAt(data: unknown, instancePath: string): unknown {
  const keys = instancePath.split('/').slice(1).map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
  return keys.reduce<any>((at, key) => at?.[key], data);
}

const noCustomInput = 'no longer needed, a theme\'s own <input id="search"> is always bound';

// Hugo lowercases keys it cannot map back, so `search.usecustominput` is listed too.
const retiredKeys: Record<string, string> = {
  showGeolocateControl: 'removed, use map.features.geolocate: {} instead',
  changeMapLayerOnZoom: 'removed, use map.features.layerOnZoom: {} instead',
  'search.useCustomInput': noCustomInput,
  'search.usecustominput': noCustomInput,
  'asset.render': 'removed, the asset page always renders from the page plan',
  'asset.useCardRendering': 'removed, the asset page always renders from the page plan',
};

/** The MapLibre options the page sets itself, and where each one comes from instead of `map.options`. */
export const OWNED_MAP_OPTIONS: Record<string, string> = {
  container: 'the map element',
  style: 'map.basemaps',
  center: "the page's center",
  zoom: "the page's zoom and mobileZoom",
  bearing: 'the map, which always starts facing north',
  pitch: 'map.pitch',
  bounds: "the page's center and zoom",
};

/** The error for a `map.options` key the page sets itself; undefined for any other key. */
export function ownedMapOption(key: string): string | undefined {
  return key in OWNED_MAP_OPTIONS ? `map.options.${key}: set by ${OWNED_MAP_OPTIONS[key]}, not map.options` : undefined;
}

function unknownMapOption(key: string): string {
  const owned = ownedMapOption(key);
  if (owned) return owned;
  const allowed = Object.keys(configSchema.properties.map.properties.options.properties);
  return `map.options.${key}: unknown key, expected one of ${allowed.join(', ')}`;
}

function formatErrors(config: unknown): string[] {
  const out: string[] = [];
  for (const error of validate.errors ?? []) {
    const path = formatPath(error.instancePath);
    const at = (key: string) => (path ? `${path}.${key}` : key);
    if (error.keyword === 'if') continue;
    if (error.keyword === 'required') out.push(`${at(error.params.missingProperty)}: required`);
    else if (error.keyword === 'additionalProperties') {
      const key = error.params.additionalProperty;
      if (path === 'map.options') out.push(unknownMapOption(key));
      else out.push(`${at(key)}: ${retiredKeys[at(key)] ?? 'unknown key'}`);
    }
    else if (error.keyword === 'enum') out.push(`${path}: ${JSON.stringify(valueAt(config, error.instancePath))} is not one of ${error.params.allowedValues.join(', ')}`);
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

/** Turns canonical config with defaults applied and basemap presets resolved. */
export function validateConfig(raw: unknown): ConfigResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const config = normaliseConfig(raw).config;
  if (!validate(config)) errors.push(...formatErrors(config));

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
