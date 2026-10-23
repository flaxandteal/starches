import type { Map as MLMap } from 'maplibre-gl';
import type { BasemapConfig, BasemapLoadResult, IBasemapLoader, MapLibreStyleBasemapConfig } from '../config.js';

export class MapLibreStyleBasemapLoader implements IBasemapLoader {
  canLoad(config: BasemapConfig): boolean {
    return config.type === 'style';
  }

  async load(map: MLMap, basemapId: string, config: BasemapConfig, insertBefore?: string): Promise<BasemapLoadResult> {
    const styleConfig = config as MapLibreStyleBasemapConfig;

    try {
      const response = await fetch(styleConfig.url);
      if (!response.ok) {
        throw new Error(`Failed to fetch style: ${response.status}`);
      }
      const style = await response.json();

      const addedSourceIds: string[] = [];
      const addedLayerIds: string[] = [];

      // Load sprite sheet from the style if present, so symbol layers can render
      if (style.sprite) {
        try {
          const spriteUrl = typeof style.sprite === 'string' ? style.sprite : style.sprite[0]?.url || style.sprite;
          const [metaResp, imgResp] = await Promise.all([
            fetch(`${spriteUrl}.json`),
            fetch(`${spriteUrl}.png`),
          ]);
          if (metaResp.ok && imgResp.ok) {
            const meta: Record<string, { x: number; y: number; width: number; height: number; pixelRatio?: number; sdf?: boolean }> = await metaResp.json();
            const blob = await imgResp.blob();
            const sheet = await createImageBitmap(blob);
            for (const [name, info] of Object.entries(meta)) {
              if (!map.hasImage(name)) {
                const sprite = await createImageBitmap(sheet, info.x, info.y, info.width, info.height);
                map.addImage(name, sprite, {
                  pixelRatio: info.pixelRatio || 1,
                  sdf: info.sdf || false,
                });
              }
            }
          }
        } catch (spriteErr) {
          console.debug('Could not load style sprites:', spriteErr);
        }
      }

      // Load glyphs from the style if present, so text labels can render
      if (style.glyphs) {
        const currentStyle = map.getStyle();
        if (!currentStyle.glyphs) {
          currentStyle.glyphs = style.glyphs;
          map.setStyle(currentStyle, { diff: true });
        }
      }

      // Add sources from the style
      for (const [sourceId, sourceDef] of Object.entries(style.sources || {})) {
        const prefixedId = `${basemapId}-${sourceId}`;
        if (!map.getSource(prefixedId)) {
          map.addSource(prefixedId, sourceDef as any);
          addedSourceIds.push(prefixedId);
        }
      }

      // Add layers from the style, remapping source references
      for (const layer of (style.layers || [])) {
        const prefixedLayerId = `${basemapId}-${layer.id}`;
        const layerDef = { ...layer, id: prefixedLayerId };
        if (layer.source) {
          layerDef.source = `${basemapId}-${layer.source}`;
        }
        if (!map.getLayer(prefixedLayerId)) {
          map.addLayer(layerDef, insertBefore);
          addedLayerIds.push(prefixedLayerId);
        }
      }

      return {
        basemapId,
        layerIds: addedLayerIds,
        sourceIds: addedSourceIds
      };
    } catch (e) {
      console.warn(`Failed to load style basemap ${basemapId}:`, e);
      return {
        basemapId,
        layerIds: [],
        sourceIds: []
      };
    }
  }
}
