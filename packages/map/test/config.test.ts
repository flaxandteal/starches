import { describe, expect, it, vi } from 'vitest';
import { basemapPresets } from '@starches/contracts/basemap-presets.js';
import { createSiteInstance } from '@starches/core';
import { loadOverlay, registerBuiltInOverlays } from '../src/overlays.js';
import { mapRegistry } from '../src/registry.js';
import { resolveMapConfig, substituteApiKeys, DEFAULT_FEATURES, type MapConfig } from '../src/config.js';
import { OWNED_MAP_OPTIONS } from '@starches/contracts/validate-config.js';
import part from '../schemas/config.part.json';

const warn = vi.fn();
const keys = { key: 'SECRET', other: 'OTHER' };

function configWith(basemapConfig: any, overlayConfig?: any): MapConfig {
  return {
    basemaps: [{ id: 'b', label: 'B', config: basemapConfig }],
    overlays: overlayConfig && [{ id: 'o', label: 'O', config: overlayConfig }]
  } as unknown as MapConfig;
}

describe('substituteApiKeys', () => {
  it('replaces placeholders in url and labelUrl', () => {
    const out = substituteApiKeys(
      configWith({ type: 'arcgis-vector', url: 'https://x/{key}/v', labelUrl: 'https://y?t={other}' }),
      keys
    );
    expect(out.basemaps[0].config).toMatchObject({ url: 'https://x/SECRET/v', labelUrl: 'https://y?t=OTHER' });
  });

  it('replaces placeholders in string and array tiles', () => {
    const str = substituteApiKeys(configWith({ type: 'raster', tiles: 'https://t/{key}/{z}' }), keys);
    expect((str.basemaps[0].config as any).tiles).toBe('https://t/SECRET/{z}');

    const arr = substituteApiKeys(configWith({ type: 'raster', tiles: ['https://a/{key}', 'https://b/{other}'] }), keys);
    expect((arr.basemaps[0].config as any).tiles).toEqual(['https://a/SECRET', 'https://b/OTHER']);
  });

  it('substitutes overlays too', () => {
    const out = substituteApiKeys(configWith({ type: 'raster', tiles: 't' }, { url: 'https://o/{key}' }), keys);
    expect((out.overlays![0].config as any).url).toBe('https://o/SECRET');
  });

  it('leaves a placeholder with no matching key as is', () => {
    const out = substituteApiKeys(configWith({ type: 'style', url: 'https://x/{missing}/{key}' }), keys);
    expect((out.basemaps[0].config as any).url).toBe('https://x/{missing}/SECRET');
  });
});

describe('resolveMapConfig', () => {
  it('turns draw on unless features are set, and keeps an empty list empty', () => {
    expect(resolveMapConfig(undefined, warn).features).toEqual({ draw: {}, basemapSwitcher: {}, overlayToggles: {} });
    expect(resolveMapConfig({ features: {} }, warn).features).toEqual({});
    expect(DEFAULT_FEATURES).toEqual(part.properties.map.properties.features.default);
  });

  const liberty = basemapPresets['openfreemap-liberty'];
  const ids = (c: MapConfig) => c.basemaps.map(b => b.id);

  it('gives a zero-config site the openfreemap-liberty basemap with attribution', () => {
    const out = resolveMapConfig(undefined, warn);
    expect(out.basemaps).toEqual([liberty]);
    expect(liberty.config.attribution).toBeTruthy();
  });

  it('expands preset names in order', () => {
    const out = resolveMapConfig({ basemaps: ['osm', 'openfreemap-bright'] }, warn);
    expect(out.basemaps).toEqual([basemapPresets.osm, basemapPresets['openfreemap-bright']]);
    expect(out.basemaps[0].config.attribution).toBeTruthy();
    expect(out.basemaps[1].config.attribution).toBeTruthy();
  });

  it('warns once on an unknown name and skips it; falls back to the default when nothing is left', () => {
    warn.mockClear();
    expect(ids(resolveMapConfig({ basemaps: ['nope', 'osm'] }, warn))).toEqual(['osm']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('nope');
    expect(resolveMapConfig({ basemaps: ['nope'] }, warn).basemaps).toEqual([liberty]);
  });

  it('keeps the order of names mixed with full objects, leaving objects unchanged', () => {
    const custom = { id: 'mine', label: 'Mine', config: { type: 'raster', tiles: 'https://t/{z}' } };
    const out = resolveMapConfig({ basemaps: ['osm', custom, 'openfreemap-bright'] }, warn);
    expect(ids(out)).toEqual(['osm', 'mine', 'openfreemap-bright']);
    expect(out.basemaps[1]).toEqual(custom);
  });

  it('keeps overlays and pitch when only those are set', () => {
    const overlay = { id: 'o', label: 'O', config: { type: 'raster', tiles: 'https://o/{z}' } };
    const out = resolveMapConfig({ overlays: [overlay], pitch: 30, basemaps: ['openfreemap-liberty'] }, warn);
    expect(out.overlays).toEqual([overlay]);
    expect(out.pitch).toBe(30);
    expect(out.basemaps).toEqual([liberty]);
  });

  it('passes map.options on and drops a key the page sets, saying where it comes from', () => {
    const messages: string[] = [];
    const out = resolveMapConfig({ options: { maxZoom: 16, container: 'x', zoom: 3 } }, (m) => messages.push(m));
    expect(out.options).toEqual({ maxZoom: 16 });
    expect(messages).toEqual(['map.options.container: set by the map element, not map.options', "map.options.zoom: set by the page's zoom and mobileZoom, not map.options"]);
    expect(resolveMapConfig(undefined, warn).options).toEqual({});
  });

  it('allows no key in the schema that the page sets', () => {
    const allowed = Object.keys(part.properties.map.properties.options.properties);
    expect(allowed).toContain('maxZoom');
    expect(allowed.filter((key) => key in OWNED_MAP_OPTIONS)).toEqual([]);
  });

  it('still substitutes apiKeys in a full-object basemap', () => {
    const raw = { apiKeys: keys, basemaps: [{ id: 'b', label: 'B', config: { type: 'arcgis-vector', url: 'https://x/{key}/v' } }] };
    expect(resolveMapConfig(raw, warn).basemaps[0].config).toMatchObject({ url: 'https://x/SECRET/v' });
  });
});


describe('substituteApiKeys', () => {
  it('replaces placeholders in url and labelUrl', () => {
    const out = substituteApiKeys(
      configWith({ type: 'arcgis-vector', url: 'https://x/{key}/v', labelUrl: 'https://y?t={other}' }),
      keys
    );
    expect(out.basemaps[0].config).toMatchObject({ url: 'https://x/SECRET/v', labelUrl: 'https://y?t=OTHER' });
  });

  it('replaces placeholders in string and array tiles', () => {
    const str = substituteApiKeys(configWith({ type: 'raster', tiles: 'https://t/{key}/{z}' }), keys);
    expect((str.basemaps[0].config as any).tiles).toBe('https://t/SECRET/{z}');

    const arr = substituteApiKeys(configWith({ type: 'raster', tiles: ['https://a/{key}', 'https://b/{other}'] }), keys);
    expect((arr.basemaps[0].config as any).tiles).toEqual(['https://a/SECRET', 'https://b/OTHER']);
  });

  it('substitutes overlays too', () => {
    const out = substituteApiKeys(configWith({ type: 'raster', tiles: 't' }, { url: 'https://o/{key}' }), keys);
    expect((out.overlays![0].config as any).url).toBe('https://o/SECRET');
  });

  it('leaves a placeholder with no matching key as is', () => {
    const out = substituteApiKeys(configWith({ type: 'style', url: 'https://x/{missing}/{key}' }), keys);
    expect((out.basemaps[0].config as any).url).toBe('https://x/{missing}/SECRET');
  });
});


const instance = createSiteInstance();
registerBuiltInOverlays(instance);

function fakeMap() {
  const calls: { kind: string; arg: any }[] = [];
  const handlers: Record<string, (e: any) => void> = {};
  const map = {
    addSource: (id: string, spec: any) => calls.push({ kind: 'source', arg: { id, spec } }),
    addLayer: (spec: any) => calls.push({ kind: 'layer', arg: spec }),
    on: (name: string, handler: (e: any) => void) => { handlers[name] = handler; },
    getLayer: () => true,
    setPaintProperty: (...args: any[]) => calls.push({ kind: 'paint', arg: args }),
  };
  return { map: map as any, calls, handlers };
}

describe('loadOverlay', () => {
  it('sends geojson-extrusion to its handler', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ type: 'FeatureCollection', features: [] }) })));
    const { map, calls } = fakeMap();
    const result = await loadOverlay(instance, map, { id: 'ex', label: 'Ex', config: { type: 'geojson-extrusion', url: 'u' } });
    vi.unstubAllGlobals();
    expect(result).toEqual({ layerId: 'ex-layer', sourceId: 'ex-source' });
    expect(calls.find(c => c.kind === 'source')?.arg.spec.type).toBe('geojson');
    expect(calls.find(c => c.kind === 'layer')?.arg.type).toBe('fill-extrusion');
  });

  it.each([
    ['slug (default)', undefined, 'slug', ['s1']],
    ['hash', 'hash', 'hash', ['h1']],
  ])('highlights extrusions by %s', async (_name, idProperty, key, expected) => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ type: 'FeatureCollection', features: [] }) })));
    const { map, calls, handlers } = fakeMap();
    await loadOverlay(instance, map, { id: 'ex', label: 'Ex', config: { type: 'geojson-extrusion', url: 'u', idProperty } } as any);
    vi.unstubAllGlobals();
    handlers.searchresults({ slugs: ['s1'], hashes: ['h1'] });
    const paint = calls.find(c => c.kind === 'paint')!.arg;
    expect(paint[2]).toEqual(['case', ['in', ['get', key], ['literal', expected]], '#e63946', '#d4d4d4']);
  });

  it.each(['raster', 'wms-export', 'unknown-type'])('loads %s as raster', async (type) => {
    const { map, calls } = fakeMap();
    const overlay = { id: 'r', label: 'R', visible: true, config: { type, tiles: 'https://t/{z}' } } as any;
    await loadOverlay(instance, map, overlay);
    expect(calls.find(c => c.kind === 'source')?.arg.spec).toMatchObject({ type: 'raster', tiles: ['https://t/{z}'] });
    expect(calls.find(c => c.kind === 'layer')?.arg).toMatchObject({ type: 'raster', layout: { visibility: 'visible' } });
  });

  it('uses a plugin handler registered for a new type', async () => {
    const load = vi.fn(async () => ({ layerId: 'l', sourceId: 's' }));
    mapRegistry(instance).extend('overlay-type', { type: 'historic', load } as any);
    const { map } = fakeMap();
    const overlay = { id: 'h', label: 'H', config: { type: 'historic' } } as any;
    expect(await loadOverlay(instance, map, overlay)).toEqual({ layerId: 'l', sourceId: 's' });
    expect(load).toHaveBeenCalledWith(map, overlay);
  });
});
