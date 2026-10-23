import { GeolocateControl } from 'maplibre-gl';
import type { MapFeature } from '../feature.js';

/** MapLibre's geolocate button; `maxZoom` defaults to one zoom past the smallest search zoom. */
export const geolocateFeature: MapFeature = {
  name: 'geolocate',
  async setup({ map, instance, options }) {
    const config = await instance.get<{ minSearchZoom: number }>('config');
    const control = new GeolocateControl({
      fitBoundsOptions: {
        maxZoom: (options.maxZoom as number | undefined) ?? config.minSearchZoom + 1
      },
      positionOptions: {
        enableHighAccuracy: true
      },
      trackUserLocation: true
    });
    map.addControl(control);
    return () => { map.removeControl(control); };
  }
};
