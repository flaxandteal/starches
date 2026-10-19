import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand.js';
import { normaliseConfig } from '../src/normalise-config.js';

describe('normaliseConfig', () => {
  it('restores camelCase keys that Hugo lowercased, at any depth', () => {
    const { config, unknownKeys } = normaliseConfig({ minsearchzoom: 7, map: { defaultbasemap: 'osm', basemaps: [{ id: 'a', config: { tilesize: 256 } }] } });
    expect(unknownKeys).toEqual([]);
    expect(config.minSearchZoom).toBe(7);
    expect(config.map.defaultBasemap).toBe('osm');
    expect(config.map.basemaps[0].config.tileSize).toBe(256);
  });

  it('maps snake_case legacy keys onto their canonical paths', () => {
    const { config, unknownKeys } = normaliseConfig({
      [`${brand.slug}_config`]: { maxmappoints: 99 },
      map_config: { pitch: 30 },
      node_config: { collapsednodes: ['a-1'] },
      default_show_full_asset: 'true',
      is_production: false,
    });
    expect(unknownKeys).toEqual([]);
    expect(config).toMatchObject({ maxMapPoints: 99, map: { pitch: 30 }, asset: { collapsedNodes: ['a-1'], defaultShowFull: true }, isProduction: false });
  });

  it('accepts the site block keys that carry the slug prefix implicitly', () => {
    const { config, unknownKeys } = normaliseConfig({ use_card_rendering: true, filter_labels: { Type: 'Kind' } });
    expect(unknownKeys).toEqual([]);
    expect(config).toMatchObject({ asset: { useCardRendering: true }, search: { filterLabels: { Type: 'Kind' } } });
  });

  it('applies defaults, nested ones only under a present parent', () => {
    expect(normaliseConfig({}).config).toEqual({
      configVersion: 1,
      showGeolocateControl: false,
      changeMapLayerOnZoom: false,
      minSearchZoom: 10,
      minSearchLength: 4,
      maxMapPoints: 300,
      timeToShowLoadingMs: 50,
      allowSearchContext: true,
    });
    expect(normaliseConfig({ carousel: {} }).config.carousel).toEqual({ path: 'img' });
  });

  it('reports unknown keys with their path and keeps them', () => {
    const { config, unknownKeys } = normaliseConfig({ nope: 1, map: { pitch: 1, wat: 2 } });
    expect(unknownKeys).toEqual(['nope', 'map.wat']);
    expect(config.nope).toBe(1);
  });

  it('leaves free-form maps alone', () => {
    const { config, unknownKeys } = normaliseConfig({ search: { filterlabels: { Some_Key: 'x' } }, plugins: { Any: 1 } });
    expect(unknownKeys).toEqual([]);
    expect(config.search.filterLabels).toEqual({ Some_Key: 'x' });
  });
});
