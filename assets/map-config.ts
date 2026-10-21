import { Map as MLMap } from 'maplibre-gl';
import type { ExtensionPoints, SiteInstance } from '@starches/contracts/runtime';
import { debugWarn } from './debug';
import { getSiteInstance } from './managers';
import { basemapPresets, defaultBasemapPreset } from './generated/basemap-presets.js';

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
}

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

type BasemapLoaderPoint = ExtensionPoints['basemap-loader'];
type OverlayTypePoint = ExtensionPoints['overlay-type'];

// getSiteInstance is typed as the narrower CoreApi, but always returns a full instance.
function instance(): SiteInstance {
  return getSiteInstance() as SiteInstance;
}

export function registerBasemapLoader(loader: IBasemapLoader): void {
  instance().extend('basemap-loader', loader as unknown as BasemapLoaderPoint);
}

export function getBasemapLoader(config: BasemapConfig): IBasemapLoader | undefined {
  const loaders = instance().extensions('basemap-loader') as unknown as IBasemapLoader[];
  return loaders.find(loader => loader.canLoad(config));
}

// Raster basemap loader (built-in)
export class RasterBasemapLoader implements IBasemapLoader {
  canLoad(config: BasemapConfig): boolean {
    return config.type === 'raster';
  }

  async load(map: MLMap, basemapId: string, config: BasemapConfig, insertBefore?: string): Promise<BasemapLoadResult> {
    const rasterConfig = config as RasterBasemapConfig;
    const sourceId = `${basemapId}-source`;
    const layerId = `${basemapId}-layer`;

    const tiles = Array.isArray(rasterConfig.tiles) ? rasterConfig.tiles : [rasterConfig.tiles];

    map.addSource(sourceId, {
      type: 'raster',
      tiles,
      tileSize: rasterConfig.tileSize || 256,
      attribution: rasterConfig.attribution
    });

    map.addLayer({
      id: layerId,
      type: 'raster',
      source: sourceId,
      layout: { visibility: 'none' }
    }, insertBefore);

    return {
      basemapId,
      layerIds: [layerId],
      sourceIds: [sourceId]
    };
  }
}

// Loads an overlay through the registered handler for its type; unregistered types load as raster.
export async function loadOverlay(
  map: MLMap,
  overlay: OverlayDefinition
): Promise<{ layerId: string; sourceId: string }> {
  const handlers = instance().extensions('overlay-type');
  const handler = handlers.find(h => h.type === overlay.config.type);
  if (handler) return handler.load(map, overlay as never);
  return loadRasterOverlay(map, overlay);
}

async function loadRasterOverlay(
  map: MLMap,
  overlay: OverlayDefinition
): Promise<{ layerId: string; sourceId: string }> {
  const sourceId = `${overlay.id}-source`;
  const layerId = `${overlay.id}-layer`;
  const rasterConfig = overlay.config as RasterOverlayConfig;
  const tiles = Array.isArray(rasterConfig.tiles)
    ? rasterConfig.tiles
    : [rasterConfig.tiles];

  map.addSource(sourceId, {
    type: 'raster',
    tiles,
    tileSize: rasterConfig.tileSize || 256,
    attribution: rasterConfig.attribution
  });

  map.addLayer({
    id: layerId,
    type: 'raster',
    source: sourceId,
    layout: { visibility: overlay.visible ? 'visible' : 'none' }
  });

  return { layerId, sourceId };
}

async function loadGeoJSONExtrusionOverlay(
  map: MLMap,
  overlay: OverlayDefinition,
  config: GeoJSONExtrusionOverlayConfig
): Promise<{ layerId: string; sourceId: string }> {
  const sourceId = `${overlay.id}-source`;
  const layerId = `${overlay.id}-layer`;
  const heightProp = config.heightProperty || 'height_m';
  const baseColor = config.baseColor || '#d4d4d4';
  const opacity = config.opacity ?? 0.7;

  const response = await fetch(config.url);
  const geojson = await response.json();

  map.addSource(sourceId, {
    type: 'geojson',
    data: geojson,
  });

  map.addLayer({
    id: layerId,
    type: 'fill-extrusion',
    source: sourceId,
    paint: {
      'fill-extrusion-color': baseColor,
      'fill-extrusion-height': ['get', heightProp],
      'fill-extrusion-base': 0,
      'fill-extrusion-opacity': opacity,
    },
    layout: { visibility: overlay.visible ? 'visible' : 'none' },
  });

  // Listen for search result events to highlight matched features
  const idProp = config.idProperty || 'slug';
  const highlightColor = config.highlightColor || '#e63946';

  map.on('searchresults' as any, (e: any) => {
    if (!map.getLayer(layerId)) return;
    const slugs: string[] = e.slugs || [];
    if (slugs.length > 0) {
      map.setPaintProperty(layerId, 'fill-extrusion-color', [
        'case',
        ['in', ['get', idProp], ['literal', slugs]],
        highlightColor,
        baseColor,
      ]);
    } else {
      map.setPaintProperty(layerId, 'fill-extrusion-color', baseColor);
    }
  });

  return { layerId, sourceId };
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

// Turns the site's map config into a MapConfig, expanding preset names; a missing config gets the default preset.
export function resolveMapConfig(raw: any): MapConfig {
  const entries: any[] = raw?.basemaps?.length ? raw.basemaps : [defaultBasemapPreset];
  const basemaps: BasemapDefinition[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') {
      basemaps.push(entry);
    } else if (basemapPresets[entry]) {
      basemaps.push(basemapPresets[entry]);
    } else {
      debugWarn(`map: unknown basemap preset "${entry}"`);
    }
  }
  if (basemaps.length === 0) basemaps.push(basemapPresets[defaultBasemapPreset]);
  const resolved = { defaultBasemap: raw?.defaultBasemap, overlays: raw?.overlays, pitch: raw?.pitch, basemaps };
  return substituteApiKeys(resolved as MapConfig, raw?.apiKeys || {});
}

// Register the built-in raster loader and overlay types
registerBasemapLoader(new RasterBasemapLoader());
const builtInOverlays: OverlayTypePoint[] = [
  { type: 'raster', load: (map, overlay) => loadRasterOverlay(map as MLMap, overlay as never) },
  {
    type: 'geojson-extrusion',
    load: (map, overlay) =>
      loadGeoJSONExtrusionOverlay(map as MLMap, overlay as never, (overlay as never as OverlayDefinition).config as GeoJSONExtrusionOverlayConfig),
  },
];
for (const handler of builtInOverlays) instance().extend('overlay-type', handler);
