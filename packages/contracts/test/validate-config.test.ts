import { Ajv } from 'ajv';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand.js';
import { basemapPresets, defaultBasemapPreset, validateConfig } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const quartzMapConfig = JSON.parse(readFileSync(join(here, 'fixtures/quartz-map-config.json'), 'utf8'));

const raster = (id: string) => ({ id, label: id, config: { type: 'raster', tiles: 'https://t/{z}/{x}/{y}', attribution: 'a' } });

describe('validateConfig', () => {
  it('rejects a defaultBasemap that matches no basemap', () => {
    const { errors } = validateConfig({
      map: { defaultBasemap: 'vector', basemaps: [raster('map'), 'osm', raster('satellite')] },
    });
    expect(errors).toEqual(['map.defaultBasemap: "vector" is not one of map, osm, satellite']);
  });

  it("accepts Quartz's map_config as Hugo delivers it", () => {
    const { config, errors, warnings } = validateConfig(quartzMapConfig);
    expect(errors).toEqual([]);
    expect(config.map?.defaultBasemap).toBe('vector');
    expect(config.map?.basemaps).toHaveLength(2);
    expect(config.map?.overlays).toHaveLength(3);
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toContain('map.overlays[0].config.attribution');
  });

  it('restores camelCase keys that Hugo lowercased', () => {
    const { config, errors } = validateConfig({ minsearchzoom: 7, map: { defaultbasemap: 'osm', basemaps: ['osm'] } });
    expect(errors).toEqual([]);
    expect(config.minSearchZoom).toBe(7);
    expect(config.map?.defaultBasemap).toBe('osm');
  });

  it('maps every legacy key to its canonical key', () => {
    const { config, errors } = validateConfig({
      [`${brand.slug}_config`]: { maxmappoints: 99 },
      [brand.slug]: { use_card_rendering: true, filter_labels: { Type: 'Kind' } },
      map_config: { pitch: 30 },
      map_api_keys: { key_one: 'k' },
      map_icons: { defaultIcon: 'place', defaultColor: '#000' },
      search_config: { usecustominput: true },
      node_config: { collapsednodes: ['a-1'] },
      default_show_full_asset: 'true',
      ros_madair: { wasm_module: 'm.wasm', index_base_url: '/i', rdf_base_uri: 'urn:x' },
      is_production: false,
    });
    expect(errors).toEqual([]);
    expect(config).toMatchObject({
      maxMapPoints: 99,
      isProduction: false,
      search: { useCustomInput: true, filterLabels: { Type: 'Kind' } },
      map: { pitch: 30, apiKeys: { key_one: 'k' }, icons: { defaultIcon: 'place', defaultColor: '#000' } },
      asset: { defaultShowFull: true, collapsedNodes: ['a-1'], useCardRendering: true },
      relations: { wasmModule: 'm.wasm', indexBaseUrl: '/i', rdfBaseUri: 'urn:x' },
    });
    expect(validateConfig({ default_show_full_asset: 'false' }).config.asset?.defaultShowFull).toBe(false);
  });

  it('canonical key beats legacy alias', () => {
    const { config } = validateConfig({ map_config: { pitch: 10 }, map: { pitch: 50 }, [`${brand.slug}_config`]: { minSearchZoom: 3 }, minSearchZoom: 8 });
    expect(config.map?.pitch).toBe(50);
    expect(config.minSearchZoom).toBe(8);
  });

  it('treats null as absent', () => {
    const { config, errors } = validateConfig({ minSearchZoom: null, map_config: null, map: { pitch: null }, search: null });
    expect(errors).toEqual([]);
    expect(config.minSearchZoom).toBe(10);
    expect(config.map?.pitch).toBeUndefined();
    expect(config.search).toBeUndefined();
  });

  it('applies schema defaults to an empty config', () => {
    const { config, errors, warnings } = validateConfig({});
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(config).toMatchObject({
      showGeolocateControl: false,
      changeMapLayerOnZoom: false,
      minSearchZoom: 10,
      minSearchLength: 4,
      maxMapPoints: 300,
      allowSearchContext: true,
    });
    expect(config.map?.basemaps).toEqual([basemapPresets[defaultBasemapPreset]]);
    expect(config.map?.defaultBasemap).toBe(defaultBasemapPreset);
  });

  it('requires attribution on a basemap definition', () => {
    const { errors } = validateConfig({
      map: { basemaps: [{ id: 'a', label: 'A', config: { type: 'raster', tiles: 'https://t' } }] },
    });
    expect(errors).toEqual(['map.basemaps[0].config.attribution: required']);
  });

  it('names an unknown key', () => {
    expect(validateConfig({ map: { foo: 1 } }).errors).toEqual(['map.foo: unknown key']);
  });

  it('reports the removed site keys as unknown', () => {
    expect(validateConfig({ plugins: {} }).errors).toEqual(['plugins: unknown key']);
    expect(validateConfig({ map: { center: [0, 0] } }).errors).toEqual(['map.center: unknown key']);
  });

  it('names an unknown preset', () => {
    expect(validateConfig({ map: { basemaps: ['nope'] } }).errors[0]).toContain('map.basemaps[0]: unknown preset "nope"');
  });

  it('leaves apiKeys names untouched', () => {
    const { config, errors } = validateConfig({ map_api_keys: { MyKey: 'a', other_key: 'b' } });
    expect(errors).toEqual([]);
    expect(config.map?.apiKeys).toEqual({ MyKey: 'a', other_key: 'b' });
  });

  it('generated validator has no imports', () => {
    const source = readFileSync(join(here, '../src/generated/config-validate.js'), 'utf8');
    expect(source.length).toBeGreaterThan(1000);
    expect(source).not.toMatch(/\bimport\b|\brequire\b/);
  });
});

describe('composed schema against the schema from before it was split into parts', () => {
  const before = JSON.parse(readFileSync(join(here, 'fixtures/config.schema.before.json'), 'utf8'));
  const after = JSON.parse(readFileSync(join(here, '../schemas/config.schema.json'), 'utf8'));
  const run = (schema: object, input: unknown) => {
    const ajv = new Ajv({ allErrors: true, useDefaults: true, allowUnionTypes: true });
    ajv.addKeyword('x-legacyAliases');
    const data = structuredClone(input);
    const validate = ajv.compile(schema);
    validate(data);
    return { data, errors: (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`).sort() };
  };
  const inputs: Record<string, unknown> = {
    demo: {},
    quartz: quartzMapConfig,
    bad: { minSearchZoom: 'x', nope: 1, search: { bad: 1 }, map: { basemaps: [{ id: 'a' }], pitch: 'p' }, asset: { collapsedNodes: [1] }, relations: { x: 1 }, carousel: { images: [{ name: 'n' }] } },
  };

  it('has the same properties and definitions, each unchanged', () => {
    const { properties: beforeProps, $defs: beforeDefs, ...beforeRest } = before;
    const { properties, $defs, $comment: comment, ...rest } = after;
    expect(comment).toBeTypeOf('string');
    expect(rest).toEqual(beforeRest);
    expect(properties).toEqual(beforeProps);
    expect($defs).toEqual(beforeDefs);
  });

  for (const [name, input] of Object.entries(inputs)) {
    it(`gives the same errors and defaults for ${name}`, () => {
      const old = run(before, input);
      const now = run(after, input);
      expect(now.errors).toEqual(old.errors);
      expect(now.data).toEqual(old.data);
      if (name === 'bad') expect(now.errors.length).toBeGreaterThan(3);
    });
  }
});
