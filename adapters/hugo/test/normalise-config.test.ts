import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts/brand';
import { validateConfig } from '@starches/contracts';
import { movedKeys } from '@starches/contracts/normalise-config';
import legacyAliases from '../config/legacy-aliases.json';
import { normaliseConfig, normaliseHugoConfig } from '../config/normalise-config.js';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (name: string) => JSON.parse(readFileSync(join(fixtures, name), 'utf8').replaceAll('{slug}', brand.slug));
const cases: Record<string, unknown> = read('cases.json');
const expected: Record<string, { config: unknown; unknownKeys: string[] }> = read('expected.json');

describe('normaliseHugoConfig', () => {
  it('migrates the retired map switches to map features with one warning each', () => {
    const on = normaliseHugoConfig({ showgeolocatecontrol: 'true', [`${brand.slug}_config`]: { changemaplayeronzoom: true } });
    expect(on.unknownKeys).toEqual([]);
    expect(on.config.map.features).toEqual({ draw: {}, basemapSwitcher: {}, overlayToggles: {}, geolocate: {}, layerOnZoom: {} });
    expect(on.config).not.toHaveProperty('showGeolocateControl');
    expect(on.warnings).toEqual([
      'showGeolocateControl: deprecated, use map.features.geolocate: {}',
      'changeMapLayerOnZoom: deprecated, use map.features.layerOnZoom: {}',
    ]);
    expect(validateConfig(on.config).errors).toEqual([]);
  });

  it('restores the case of map options and keeps plugin paths as written', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ map: { options: { maxzoom: 16, renderworldcopies: false }, plugins: ['map/Heatmap.ts'] } });
    expect(unknownKeys).toEqual([]);
    expect(config.map.options).toEqual({ maxZoom: 16, renderWorldCopies: false });
    expect(config.map.plugins).toEqual(['map/Heatmap.ts']);
  });

  it('drops a false retired switch, keeping the features as they were', () => {
    const off = normaliseHugoConfig({ showGeolocateControl: false, map: { features: { draw: {} } } });
    expect(off.config.map.features).toEqual({ draw: {} });
    expect(off.warnings).toEqual(['showGeolocateControl: deprecated, use map.features.geolocate: {}']);
  });

  it('restores camelCase keys that Hugo lowercased, at any depth', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ minsearchzoom: 7, map: { defaultbasemap: 'osm', basemaps: [{ id: 'a', config: { tilesize: 256 } }] } });
    expect(unknownKeys).toEqual([]);
    expect(config.search.minSearchZoom).toBe(7);
    expect(config.map.defaultBasemap).toBe('osm');
    expect(config.map.basemaps[0].config.tileSize).toBe(256);
  });

  it('maps snake_case legacy keys onto their canonical paths', () => {
    const { config, unknownKeys } = normaliseHugoConfig({
      [`${brand.slug}_config`]: { maxmappoints: 99 },
      map_config: { pitch: 30 },
      node_config: { collapsednodes: ['a-1'] },
      default_show_full_asset: 'true',
      is_production: false,
    });
    expect(unknownKeys).toEqual([]);
    expect(config).toMatchObject({ map: { pitch: 30, maxMapPoints: 99 }, asset: { collapsedNodes: ['a-1'], defaultShowFull: true }, isProduction: false });
  });

  it('accepts the site block keys that carry the slug prefix implicitly', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ use_card_rendering: true, filter_labels: { Type: 'Kind' } });
    expect(unknownKeys).toEqual(['asset.useCardRendering']);
    expect(config).toMatchObject({ asset: { useCardRendering: true }, search: { filterLabels: { Type: 'Kind' } } });
  });

  it('turns the strings true and false into booleans', () => {
    expect(normaliseHugoConfig({ default_show_full_asset: 'true' }).config.asset.defaultShowFull).toBe(true);
    expect(normaliseHugoConfig({ default_show_full_asset: 'false' }).config.asset.defaultShowFull).toBe(false);
  });

  it('canonical key beats legacy alias', () => {
    const { config } = normaliseHugoConfig({ map_config: { pitch: 10 }, map: { pitch: 50 }, [`${brand.slug}_config`]: { minSearchZoom: 3 }, minSearchZoom: 8 });
    expect(config.map.pitch).toBe(50);
    expect(config.search.minSearchZoom).toBe(8);
    expect(normaliseHugoConfig({ minSearchZoom: 8, search: { minSearchZoom: 5 } }).config.search.minSearchZoom).toBe(5);
  });

  it('moves the old top-level search and map keys under search and map, as legacy-aliases.json lists them', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ minsearchzoom: 7, minSearchLength: 2, [`${brand.slug}_config`]: { allowsearchcontext: false }, maxMapPoints: 99 });
    expect(unknownKeys).toEqual([]);
    expect(config.search).toMatchObject({ minSearchZoom: 7, minSearchLength: 2, allowSearchContext: false });
    expect(config.map.maxMapPoints).toBe(99);
    for (const [key, parent] of Object.entries(movedKeys)) {
      expect((legacyAliases as Record<string, string>)[`{slug}.${key.toLowerCase()}`]).toBe(`${parent}.${key}`);
    }
  });

  it('gives the page the moved keys at the top level too, with their defaults', () => {
    expect(normaliseConfig({ search: { minSearchZoom: 6 }, map: { maxMapPoints: 20 } }).config).toMatchObject({ minSearchZoom: 6, maxMapPoints: 20, minSearchLength: 4, allowSearchContext: true });
    expect(normaliseConfig({ minSearchZoom: 3 }).config).toMatchObject({ minSearchZoom: 3, maxMapPoints: 300 });
  });

  it('treats null as absent', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ minSearchZoom: null, map_config: null, map: { pitch: null }, search: null });
    expect(unknownKeys).toEqual([]);
    expect(normaliseConfig({ minSearchZoom: null }).config.minSearchZoom).toBe(10);
    expect(config.map.pitch).toBeUndefined();
    expect(config.search).toBeUndefined();
  });

  it('leaves free-form maps alone', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ search: { filterlabels: { Some_Key: 'x' } }, map_api_keys: { MyKey: 'a', other_key: 'b' } });
    expect(unknownKeys).toEqual([]);
    expect(config.search.filterLabels).toEqual({ Some_Key: 'x' });
    expect(config.map.apiKeys).toEqual({ MyKey: 'a', other_key: 'b' });
  });

  it('reports unknown keys with their path and keeps them', () => {
    const { config, unknownKeys } = normaliseHugoConfig({ nope: 1, map: { pitch: 1, wat: 2 } });
    expect(unknownKeys).toEqual(['nope', 'map.wat']);
    expect(config.nope).toBe(1);
  });
});

describe('the page normaliser against the output of the combined normaliser it replaced', () => {
  it('covers every recorded case', () => {
    expect(Object.keys(cases)).toEqual(Object.keys(expected));
    expect(Object.keys(cases).length).toBeGreaterThan(10);
  });

  for (const [name, input] of Object.entries(cases)) {
    it(`gives the same config and unknown keys for ${name}`, () => {
      expect(normaliseConfig(input)).toEqual(expected[name]);
    });
  }
});

describe('Hugo config through validateConfig', () => {
  it("accepts Quartz's map_config as Hugo delivers it", () => {
    const { config, errors, warnings } = validateConfig(normaliseHugoConfig(cases.quartzMapConfig).config);
    expect(errors).toEqual([]);
    expect(config.map?.defaultBasemap).toBe('vector');
    expect(config.map?.basemaps).toHaveLength(2);
    expect(config.map?.overlays).toHaveLength(3);
    expect(warnings).toHaveLength(3);
  });

  it('maps every legacy key to its canonical key', () => {
    const { config, errors } = validateConfig(normaliseHugoConfig(cases.everyLegacyKey).config);
    expect(errors).toEqual(['asset.useCardRendering: removed, the asset page always renders from the page plan']);
    expect(config).toMatchObject({
      isProduction: false,
      search: { useCustomInput: true, filterLabels: { Type: 'Kind' } },
      map: { pitch: 30, maxMapPoints: 99, apiKeys: { key_one: 'k' }, icons: { defaultIcon: 'place', defaultColor: '#000' } },
      asset: { defaultShowFull: true, collapsedNodes: ['a-1'], useCardRendering: true },
      relations: { wasmModule: 'm.wasm', indexBaseUrl: '/i', rdfBaseUri: 'urn:x' },
    });
  });
});
