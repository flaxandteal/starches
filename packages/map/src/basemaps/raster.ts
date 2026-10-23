import type { Map as MLMap } from 'maplibre-gl';
import type { BasemapConfig, BasemapLoadResult, IBasemapLoader, RasterBasemapConfig } from '../config.js';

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
