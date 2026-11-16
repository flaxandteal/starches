import type { Map as MLMap } from 'maplibre-gl';
import type { CoreApi } from '@starches/contracts/runtime';
import type { GeoJSONExtrusionOverlayConfig, OverlayDefinition, RasterOverlayConfig } from '../config.js';
import { mapRegistry } from '../features/registry.js';
import type { ExtensionPoints } from '../features/registry.js';

type OverlayTypePoint = ExtensionPoints['overlay-type'];

// Loads an overlay through the registered handler for its type; unregistered types load as raster.
export async function loadOverlay(
  instance: CoreApi,
  map: MLMap,
  overlay: OverlayDefinition
): Promise<{ layerId: string; sourceId: string }> {
  const handlers = mapRegistry(instance).extensions('overlay-type');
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
    const matched: string[] = (idProp === 'hash' ? e.hashes : e.slugs) || [];
    if (matched.length > 0) {
      map.setPaintProperty(layerId, 'fill-extrusion-color', [
        'case',
        ['in', ['get', idProp], ['literal', matched]],
        highlightColor,
        baseColor,
      ]);
    } else {
      map.setPaintProperty(layerId, 'fill-extrusion-color', baseColor);
    }
  });

  return { layerId, sourceId };
}

const builtInOverlays: OverlayTypePoint[] = [
  { type: 'raster', load: (map, overlay) => loadRasterOverlay(map as MLMap, overlay as never) },
  {
    type: 'geojson-extrusion',
    load: (map, overlay) =>
      loadGeoJSONExtrusionOverlay(map as MLMap, overlay as never, (overlay as never as OverlayDefinition).config as GeoJSONExtrusionOverlayConfig),
  },
];

export function registerBuiltInOverlays(instance: CoreApi): void {
  for (const handler of builtInOverlays) mapRegistry(instance).extend('overlay-type', handler);
}
