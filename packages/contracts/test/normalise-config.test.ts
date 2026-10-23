import { describe, expect, it } from 'vitest';
import { normaliseConfig } from '../src/normalise-config.js';

describe('normaliseConfig', () => {
  it('applies defaults, nested ones only under a present parent', () => {
    expect(normaliseConfig({}).config).toEqual({
      showGeolocateControl: false,
      changeMapLayerOnZoom: false,
      minSearchZoom: 10,
      minSearchLength: 4,
      maxMapPoints: 300,
      allowSearchContext: true,
    });
    expect(normaliseConfig({ carousel: {} }).config.carousel).toEqual({ path: 'img' });
  });

  it('reports unknown keys with their path and keeps them', () => {
    const { config, unknownKeys } = normaliseConfig({ nope: 1, map: { pitch: 1, wat: 2 } });
    expect(unknownKeys).toEqual(['nope', 'map.wat']);
    expect(config.nope).toBe(1);
  });

  it('reports a lowercased key as unknown instead of restoring it', () => {
    const { config, unknownKeys } = normaliseConfig({ minsearchzoom: 7, map: { defaultbasemap: 'osm' } });
    expect(unknownKeys).toEqual(['minsearchzoom', 'map.defaultbasemap']);
    expect(config.minSearchZoom).toBe(10);
  });

  it('leaves free-form maps alone', () => {
    const { config, unknownKeys } = normaliseConfig({ search: { filterLabels: { Some_Key: 'x' } } });
    expect(unknownKeys).toEqual([]);
    expect(config.search.filterLabels).toEqual({ Some_Key: 'x' });
  });
});
