import type { MapFeature } from '../feature.js';

/** What the map page and the layer manager read to add and order the zoomed-out asset layer. */
export interface LayerOnZoomService {
  /** Asset layers to query for clicks, in order. */
  layers: string[];
  /** Zoom where the detailed layer starts and the flat layer stops. */
  minZoom: number;
}

/** Switches the asset layer to a flat circle layer when zoomed out past the smallest search zoom. */
export const layerOnZoomFeature: MapFeature = {
  name: 'layerOnZoom',
  async setup({ instance }) {
    const config = await instance.get<{ minSearchZoom: number }>('config');
    instance.provide('layerOnZoom', { layers: ['assets', 'assets-flat'], minZoom: config.minSearchZoom } satisfies LayerOnZoomService);
  }
};
