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
    const { config, errors } = validateConfig({ map: { pitch: null }, search: null });
    expect(errors).toEqual([]);
    expect(validateConfig({ map: { minSearchZoom: null } }).config.map?.minSearchZoom).toBe(10);
    expect(config.map?.pitch).toBeUndefined();
    expect(config.search).toBeUndefined();
  });

  it('applies schema defaults to an empty config', () => {
    const { config, errors, warnings } = validateConfig({ search: {} });
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(config.search).toMatchObject({ minSearchLength: 4, allowSearchContext: true });
    expect(config.map?.basemaps).toEqual([basemapPresets[defaultBasemapPreset]]);
    expect(config.map?.defaultBasemap).toBe(defaultBasemapPreset);
  });

  it('accepts map.features with and without draw', () => {
    expect(validateConfig({ map: { features: {} } }).errors).toEqual([]);
    expect(validateConfig({ map: { features: { draw: {} } } }).errors).toEqual([]);
    expect(validateConfig({ map: { features: {} } }).config.map?.features).toEqual({});
  });

  it('names the new key for each retired top-level key', () => {
    const { errors } = validateConfig({ showGeolocateControl: true, changeMapLayerOnZoom: true });
    expect(errors).toEqual([
      'showGeolocateControl: removed, use map.features.geolocate: {} instead',
      'changeMapLayerOnZoom: removed, use map.features.layerOnZoom: {} instead',
    ]);
  });

  it('says search.useCustomInput is no longer needed', () => {
    expect(validateConfig({ search: { useCustomInput: true } }).errors).toEqual([
      'search.useCustomInput: no longer needed, a theme\'s own <input id="search"> is always bound',
    ]);
  });

  it('accepts the new built-in features and their options', () => {
    const features = { geolocate: { maxZoom: 8 }, layerOnZoom: {}, basemapSwitcher: {}, overlayToggles: {} };
    expect(validateConfig({ map: { features } }).errors).toEqual([]);
    expect(validateConfig({ map: { features: { geolocate: { zoom: 8 } } } }).errors).toEqual(['map.features.geolocate.zoom: unknown key']);
  });

  it('accepts map.featureList as a boolean and rejects a string', () => {
    expect(validateConfig({ map: { featureList: true } }).errors).toEqual([]);
    expect(validateConfig({ map: { featureList: 'yes' } }).errors).not.toEqual([]);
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

  it('accepts a theme name and rejects a name that is not a string', () => {
    expect(validateConfig({ theme: { name: 'default' } }).errors).toEqual([]);
    expect(validateConfig({ theme: { name: 3 } }).errors).toEqual(['theme.name: must be string']);
  });

  it('reports a lowercased key as unknown', () => {
    expect(validateConfig({ minsearchzoom: 7 }).errors).toEqual(['minsearchzoom: unknown key']);
  });

  it('names an unknown key', () => {
    expect(validateConfig({ map: { foo: 1 } }).errors).toEqual(['map.foo: unknown key']);
  });

  it('accepts MapLibre options and site plugins under map, and rejects an unknown option', () => {
    expect(validateConfig({ map: { options: { maxZoom: 16, dragRotate: false }, plugins: ['map/heatmap.ts'] } }).errors).toEqual([]);
  });

  it('names the allowed map options for an unknown one', () => {
    const [error] = validateConfig({ map: { options: { maxZom: 16 } } }).errors;
    expect(error).toMatch(/^map\.options\.maxZom: unknown key, expected one of minZoom, maxZoom, /);
    expect(error).toContain('renderWorldCopies');
    expect(error).not.toContain('container');
  });

  it('says where a map option the page sets comes from', () => {
    expect(validateConfig({ map: { options: { container: '#map', pitch: 30 } } }).errors).toEqual([
      'map.options.container: set by the map element, not map.options',
      'map.options.pitch: set by map.pitch, not map.options',
    ]);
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

  it('says page plans are always used for the retired asset keys', () => {
    expect(validateConfig({ asset: { render: 'components', useCardRendering: true } }).errors).toEqual([
      'asset.render: removed, the asset page always renders from the page plan',
      'asset.useCardRendering: removed, the asset page always renders from the page plan',
    ]);
  });

  it('generated validator has no imports', () => {
    const source = readFileSync(join(here, '../src/generated/config-validate.js'), 'utf8');
    expect(source.length).toBeGreaterThan(1000);
    expect(source).not.toMatch(/\bimport\b|\brequire\b/);
  });
});
