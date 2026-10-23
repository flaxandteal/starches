import type { MapFeature, MapLoadState } from '../feature.js';
import { BasemapSwitchControl, basemapOptionsFromConfig } from '../controls.js';

/** The radio list of basemaps, top left. */
export const basemapSwitcherFeature: MapFeature = {
  name: 'basemapSwitcher',
  async setup({ map, instance }) {
    const { config, basemapResults } = await instance.get<MapLoadState>('mapLoad');
    const defaultBasemap = config.defaultBasemap || config.basemaps[0]?.id || 'vector';
    const control = new BasemapSwitchControl(basemapOptionsFromConfig(config.basemaps), defaultBasemap);
    control.registerBasemapResults(basemapResults);
    map.addControl(control, 'top-left');
    return () => { map.removeControl(control); };
  }
};
