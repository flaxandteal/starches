import { LngLat } from 'maplibre-gl';

// Imports MapLibre itself, which must be the page's one copy, then fails as it loads.
throw new Error(`plugin failed at ${new LngLat(0, 0).toString()}`);
