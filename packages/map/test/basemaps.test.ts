import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';
import { getBasemapLoader, registerBasemapLoader, registerBuiltInBasemaps } from '../src/basemaps/index.js';
import { RasterBasemapLoader } from '../src/basemaps/raster.js';
import { MapLibreStyleBasemapLoader } from '../src/basemaps/style.js';
import { mapRegistry } from '../src/registry.js';

describe('built-in basemap loaders', () => {
  it('raster loads raster only, style loads style only', () => {
    const raster = new RasterBasemapLoader();
    const style = new MapLibreStyleBasemapLoader();
    expect([raster.canLoad({ type: 'raster', tiles: 't' }), raster.canLoad({ type: 'style', url: 'u' })]).toEqual([true, false]);
    expect([style.canLoad({ type: 'style', url: 'u' }), style.canLoad({ type: 'raster', tiles: 't' })]).toEqual([true, false]);
  });

  it('registerBuiltInBasemaps registers both', () => {
    const instance = createSiteInstance();
    registerBuiltInBasemaps(instance);
    expect(getBasemapLoader(instance, { type: 'raster', tiles: 't' })).toBeInstanceOf(RasterBasemapLoader);
    expect(getBasemapLoader(instance, { type: 'style', url: 'u' })).toBeInstanceOf(MapLibreStyleBasemapLoader);
  });
});

describe('basemap loader registry', () => {
  it('puts a registered loader on the basemap-loader extension point and picks the first that can load', () => {
    const instance = createSiteInstance();
    const first = { canLoad: (c: any) => c.type === 'custom-a', load: vi.fn() };
    const second = { canLoad: (c: any) => c.type === 'custom-a' || c.type === 'custom-b', load: vi.fn() };
    registerBasemapLoader(instance, first as any);
    registerBasemapLoader(instance, second as any);
    const registered = mapRegistry(instance).extensions('basemap-loader');
    expect(registered).toContain(first);
    expect(registered).toContain(second);
    expect(getBasemapLoader(instance, { type: 'custom-a' } as any)).toBe(first);
    expect(getBasemapLoader(instance, { type: 'custom-b' } as any)).toBe(second);
    expect(getBasemapLoader(instance, { type: 'nothing' } as any)).toBeUndefined();
  });
});
