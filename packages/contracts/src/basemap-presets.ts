import type { BasemapDefinition } from './generated/types.js';

export const defaultBasemapPreset = 'openfreemap-liberty';

// Each preset names its licence and attribution. Ids are what site config refers to.
export const basemapPresets: Record<string, BasemapDefinition> = {
  // OpenStreetMap tiles: data ODbL, attribution required. The tile servers are for light use only (tile usage policy).
  osm: {
    id: 'osm',
    label: 'OpenStreetMap',
    config: {
      type: 'raster',
      tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  // OpenFreeMap: free, no key. Data ODbL, OpenMapTiles schema CC-BY 4.0, so credit all three.
  'openfreemap-bright': {
    id: 'openfreemap-bright',
    label: 'Bright',
    config: {
      type: 'style',
      url: 'https://tiles.openfreemap.org/styles/bright',
      attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
    },
  },
  // Same service and licence as openfreemap-bright. The zero-config default.
  'openfreemap-liberty': {
    id: 'openfreemap-liberty',
    label: 'Liberty',
    config: {
      type: 'style',
      url: 'https://tiles.openfreemap.org/styles/liberty',
      attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
    },
  },
};
