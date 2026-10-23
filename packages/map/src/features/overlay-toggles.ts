import type { MapFeature, MapLoadState } from '../feature.js';
import { OverlayToggleControl, overlayOptionsFromConfig } from '../controls.js';

/** The checkbox list of overlays, top left; absent when the config has no overlays. */
export const overlayTogglesFeature: MapFeature = {
  name: 'overlayToggles',
  async setup({ map, instance }) {
    const { config, overlayLayers } = await instance.get<MapLoadState>('mapLoad');
    if (!config.overlays?.length) return;
    const control = new OverlayToggleControl(overlayOptionsFromConfig(config.overlays, overlayLayers));
    map.addControl(control, 'top-left');
    return () => { map.removeControl(control); };
  }
};
