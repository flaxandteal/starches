import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { basemapPresets, defaultBasemapPreset, validateConfig } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));

const raster = (id: string) => ({ id, label: id, config: { type: 'raster', tiles: 'https://t/{z}/{x}/{y}', attribution: 'a' } });

describe('validateConfig', () => {
  it('rejects a defaultBasemap that matches no basemap', () => {
    const { errors } = validateConfig({
      map: { defaultBasemap: 'vector', basemaps: [raster('map'), 'osm', raster('satellite')] },
    });
    expect(errors).toEqual(['map.defaultBasemap: "vector" is not one of map, osm, satellite']);
  });

  it('treats null as absent', () => {
    const { config, errors } = validateConfig({ minSearchZoom: null, map: { pitch: null }, search: null });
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

  it('accepts map.features with and without draw', () => {
    expect(validateConfig({ map: { features: {} } }).errors).toEqual([]);
    expect(validateConfig({ map: { features: { draw: {} } } }).errors).toEqual([]);
    expect(validateConfig({ map: { features: {} } }).config.map?.features).toEqual({});
  });

  it('rejects draw options that are not an empty object', () => {
    expect(validateConfig({ map: { features: { draw: true } } }).errors).toEqual(['map.features.draw: must be object']);
    expect(validateConfig({ map: { features: { draw: { x: 1 } } } }).errors).toEqual(['map.features.draw.x: unknown key']);
  });

  it('requires attribution on a basemap definition', () => {
    const { errors } = validateConfig({
      map: { basemaps: [{ id: 'a', label: 'A', config: { type: 'raster', tiles: 'https://t' } }] },
    });
    expect(errors).toEqual(['map.basemaps[0].config.attribution: required']);
  });

  it('reports a lowercased key as unknown', () => {
    expect(validateConfig({ minsearchzoom: 7 }).errors).toEqual(['minsearchzoom: unknown key']);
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
    const { config, errors } = validateConfig({ map: { apiKeys: { MyKey: 'a', other_key: 'b' } } });
    expect(errors).toEqual([]);
    expect(config.map?.apiKeys).toEqual({ MyKey: 'a', other_key: 'b' });
  });

  it('generated validator has no imports', () => {
    const source = readFileSync(join(here, '../src/generated/config-validate.js'), 'utf8');
    expect(source.length).toBeGreaterThan(1000);
    expect(source).not.toMatch(/\bimport\b|\brequire\b/);
  });
});
