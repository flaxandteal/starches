import type { Map as MLMap } from 'maplibre-gl';
import { basemapPresets, defaultBasemapPreset } from '@starches/contracts/basemap-presets.js';
import { ownedMapOption } from '@starches/contracts/validate-config.js';

// Basemap configuration types
export interface RasterBasemapConfig {
  type: 'raster';
  tiles: string | string[];
  tileSize?: number;
  attribution?: string;
}

export interface VectorTileSupplementConfig {
  url: string;
  sourceLayers: string[];
}

export interface ArcGISVectorBasemapConfig {
  type: 'arcgis-vector';
  url: string;
  labelUrl?: string;
  supplements?: VectorTileSupplementConfig[];
  attribution?: string;
}

export interface MapLibreStyleBasemapConfig {
  type: 'style';
  url: string;
  attribution?: string;
}

export type BasemapConfig = RasterBasemapConfig | ArcGISVectorBasemapConfig | MapLibreStyleBasemapConfig;

export interface BasemapDefinition {
  id: string;
  label: string;
  config: BasemapConfig;
}

// Overlay configuration types
export interface RasterOverlayConfig {
  type: 'raster' | 'wms-export';
  tiles: string | string[];
  tileSize?: number;
  attribution?: string;
}

export interface GeoJSONExtrusionOverlayConfig {
  type: 'geojson-extrusion';
  url: string;
  heightProperty?: string;
  idProperty?: string;
  baseColor?: string;
  highlightColor?: string;
  opacity?: number;
}

export type OverlayConfig = RasterOverlayConfig | GeoJSONExtrusionOverlayConfig;

export interface OverlayDefinition {
  id: string;
  label: string;
  config: OverlayConfig;
  visible?: boolean;
}

// Main map configuration
export interface MapConfig {
  basemaps: BasemapDefinition[];
  defaultBasemap: string;
  overlays?: OverlayDefinition[];
  pitch?: number;
  /** Passed to MapLibre's `Map` over the defaults; never holds a key the page sets (`ownedMapOption`). */
  options: Record<string, unknown>;
  /** Feature name to that feature's options; the names `runFeatures` sets up. */
  features: Record<string, Record<string, unknown>>;
}

export const DEFAULT_FEATURES: MapConfig['features'] = { draw: {}, basemapSwitcher: {}, overlayToggles: {} };

// Basemap loader result - tracks what was added to the map
export interface BasemapLoadResult {
  basemapId: string;
  layerIds: string[];
  sourceIds: string[];
}

// Abstract interface for basemap loaders
export interface IBasemapLoader {
  canLoad(config: BasemapConfig): boolean;
  load(map: MLMap, basemapId: string, config: BasemapConfig, insertBefore?: string): Promise<BasemapLoadResult>;
}

// Substitute {key} placeholders in all URL/tile fields of a MapConfig
export function substituteApiKeys(config: MapConfig, keys: Record<string, string>): MapConfig {
  const sub = (s: string) => s.replace(/\{(\w+)\}/g, (match, key) => keys[key] ?? match);
  const subConfig = (c: any) => {
    const out = { ...c };
    if (typeof out.url === 'string') out.url = sub(out.url);
    if (typeof out.labelUrl === 'string') out.labelUrl = sub(out.labelUrl);
    if (typeof out.tiles === 'string') out.tiles = sub(out.tiles);
    if (Array.isArray(out.tiles)) out.tiles = out.tiles.map(sub);
    return out;
  };
  return {
    ...config,
    basemaps: config.basemaps.map(b => ({ ...b, config: subConfig(b.config) })),
    overlays: config.overlays?.map(o => ({ ...o, config: subConfig(o.config) })),
  };
}

function siteMapOptions(raw: unknown, warn: (message: string) => void): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    const owned = ownedMapOption(key);
    if (owned) warn(owned);
    else options[key] = value;
  }
  return options;
}

// Turns the site's map config into a MapConfig, expanding preset names; a missing config gets the default preset.
export function resolveMapConfig(raw: any, warn: (message: string) => void): MapConfig {
  const entries: any[] = raw?.basemaps?.length ? raw.basemaps : [defaultBasemapPreset];
  const basemaps: BasemapDefinition[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') {
      basemaps.push(entry);
    } else if (basemapPresets[entry]) {
      basemaps.push(basemapPresets[entry] as unknown as BasemapDefinition);
    } else {
      warn(`map: unknown basemap preset "${entry}"`);
    }
  }
  if (basemaps.length === 0) basemaps.push(basemapPresets[defaultBasemapPreset] as unknown as BasemapDefinition);
  const resolved = { defaultBasemap: raw?.defaultBasemap, overlays: raw?.overlays, pitch: raw?.pitch, options: siteMapOptions(raw?.options, warn), features: raw?.features ?? DEFAULT_FEATURES, basemaps };
  return substituteApiKeys(resolved as MapConfig, raw?.apiKeys || {});
}
