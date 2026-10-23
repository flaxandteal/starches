import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';

vi.mock('@esri/maplibre-arcgis', () => ({ VectorTileLayer: { fromUrl: vi.fn() } }));

import { arcgisTransformRequest } from '../src/basemaps/arcgis-request.js';
import { registerArcgisBasemaps } from '../src/basemaps/arcgis.js';
import { getBasemapLoader } from '../src/basemaps/index.js';

describe('arcgisTransformRequest', () => {
  it('adds f=json to an ArcGIS REST url', () => {
    expect(arcgisTransformRequest('https://h/arcgis/rest/services/x/VectorTileServer')).toEqual({
      url: 'https://h/arcgis/rest/services/x/VectorTileServer?f=json',
    });
    expect(arcgisTransformRequest('https://h/x/MapServer?a=1')).toEqual({ url: 'https://h/x/MapServer?a=1&f=json' });
  });

  it('leaves binary requests and urls that already have f=json', () => {
    expect(arcgisTransformRequest('https://h/x/VectorTileServer/tile/1.pbf')).toBeUndefined();
    expect(arcgisTransformRequest('https://h/x/MapServer/tile.png')).toBeUndefined();
    expect(arcgisTransformRequest('https://h/x/MapServer?f=json')).toBeUndefined();
  });

  it('returns undefined for other urls', () => {
    expect(arcgisTransformRequest('https://tiles.openfreemap.org/styles/bright')).toBeUndefined();
  });
});

describe('registerArcgisBasemaps', () => {
  it('registers a loader for arcgis-vector only', () => {
    const instance = createSiteInstance();
    registerArcgisBasemaps(instance);
    expect(getBasemapLoader(instance, { type: 'arcgis-vector', url: 'u' })).toBeDefined();
    expect(getBasemapLoader(instance, { type: 'raster', tiles: 't' })).toBeUndefined();
  });
});
