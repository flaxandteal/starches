import { describe, expect, it } from 'vitest';
import { normaliseConfig, pageConfig } from '../src/normalise-config.js';

describe('normaliseConfig', () => {
  it('applies defaults, nested ones only under a present parent', () => {
    expect(normaliseConfig({}).config).toEqual({});
    expect(normaliseConfig({ search: {} }).config.search).toEqual({ minSearchLength: 4, allowSearchContext: true });
    expect(normaliseConfig({ map: {} }).config.map.maxMapPoints).toBe(300);
    expect(normaliseConfig({ map: {} }).config.map.minSearchZoom).toBe(10);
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
    expect(config.minsearchzoom).toBe(7);
  });

  it('leaves free-form maps alone', () => {
    const { config, unknownKeys } = normaliseConfig({ search: { filterLabels: { Some_Key: 'x' } } });
    expect(unknownKeys).toEqual([]);
    expect(config.search.filterLabels).toEqual({ Some_Key: 'x' });
  });
});

describe('pageConfig', () => {
  it('keeps the runtime keys and strips the build keys, top-level and under map, search and theme', () => {
    const site = {
      map: { minSearchZoom: 6, features: { draw: {} }, presets: { home: { zoom: 3 } }, index: { category: 'Type' } },
      search: { minSearchLength: 3, index: false, cards: { store: 'sharded' } },
      theme: { name: 'default', tokens: { color: { text: '#000' } } },
      components: '*',
      models: { g1: { name: 'Place' } },
      indexes: { mine: { use: './mine.js' } },
      permissions: { Place: true },
    };
    expect(pageConfig(site)).toEqual({
      map: { minSearchZoom: 6, features: { draw: {} } },
      search: { minSearchLength: 3 },
      theme: { name: 'default' },
      components: '*',
    });
  });
});
