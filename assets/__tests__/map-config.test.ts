import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const debugWarn = vi.fn();
vi.mock('../debug', () => ({ debugWarn: (...args: any[]) => debugWarn(...args), debug: () => {}, debugError: () => {}, isDebug: true }));

vi.mock('maplibre-gl', () => ({ Map: class {}, Marker: class {} }));

import { resolveMapConfig, substituteApiKeys, registerBasemapLoader, getBasemapLoader, loadOverlay, type MapConfig } from '../map-config';
import { getSiteInstance } from '../managers';
import { mapRegistry } from '@starches/map';
import { buildIconConfig } from '../map-icons';
import { basemapPresets } from '../generated/basemap-presets.js';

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

describe('buildIconConfig', () => {
  it('returns defaults with no params', () => {
    const config = buildIconConfig();
    expect(config.defaultIcon).toBe('place');
    expect(config.defaultColor).toBeTruthy();
    expect(Object.keys(config.categories).length).toBeGreaterThan(0);
  });

  it('overrides defaults and merges categories over the built-in ones', () => {
    const builtIn = buildIconConfig().categories;
    const firstKey = Object.keys(builtIn)[0];
    const config = buildIconConfig({
      defaultIcon: 'star',
      defaultColor: '#123456',
      categories: { [firstKey]: { icon: 'custom' }, Extra: { icon: 'extra' } }
    });
    expect(config.defaultIcon).toBe('star');
    expect(config.defaultColor).toBe('#123456');
    expect(config.categories[firstKey].icon).toBe('custom');
    expect(config.categories.Extra.icon).toBe('extra');
    expect(Object.keys(config.categories).length).toBe(Object.keys(builtIn).length + 1);
  });
});

describe('resolveMapConfig', () => {
  const liberty = basemapPresets['openfreemap-liberty'];
  const ids = (c: MapConfig) => c.basemaps.map(b => b.id);

  it('gives a zero-config site the openfreemap-liberty basemap with attribution', () => {
    const out = resolveMapConfig(undefined);
    expect(out.basemaps).toEqual([liberty]);
    expect(liberty.config.attribution).toBeTruthy();
  });

  it('expands preset names in order', () => {
    const out = resolveMapConfig({ basemaps: ['osm', 'openfreemap-bright'] });
    expect(out.basemaps).toEqual([basemapPresets.osm, basemapPresets['openfreemap-bright']]);
    expect(out.basemaps[0].config.attribution).toBeTruthy();
    expect(out.basemaps[1].config.attribution).toBeTruthy();
  });

  it('warns once on an unknown name and skips it; falls back to the default when nothing is left', () => {
    debugWarn.mockClear();
    expect(ids(resolveMapConfig({ basemaps: ['nope', 'osm'] }))).toEqual(['osm']);
    expect(debugWarn).toHaveBeenCalledTimes(1);
    expect(debugWarn.mock.calls[0][0]).toContain('nope');
    expect(resolveMapConfig({ basemaps: ['nope'] }).basemaps).toEqual([liberty]);
  });

  it('keeps the order of names mixed with full objects, leaving objects unchanged', () => {
    const custom = { id: 'mine', label: 'Mine', config: { type: 'raster', tiles: 'https://t/{z}' } };
    const out = resolveMapConfig({ basemaps: ['osm', custom, 'openfreemap-bright'] });
    expect(ids(out)).toEqual(['osm', 'mine', 'openfreemap-bright']);
    expect(out.basemaps[1]).toEqual(custom);
  });

  it('keeps overlays and pitch when only those are set', () => {
    const overlay = { id: 'o', label: 'O', config: { type: 'raster', tiles: 'https://o/{z}' } };
    const out = resolveMapConfig({ overlays: [overlay], pitch: 30, basemaps: ['openfreemap-liberty'] });
    expect(out.overlays).toEqual([overlay]);
    expect(out.pitch).toBe(30);
    expect(out.basemaps).toEqual([liberty]);
  });

  it('still substitutes apiKeys in a full-object basemap', () => {
    const raw = { apiKeys: keys, basemaps: [{ id: 'b', label: 'B', config: { type: 'arcgis-vector', url: 'https://x/{key}/v' } }] };
    expect(resolveMapConfig(raw).basemaps[0].config).toMatchObject({ url: 'https://x/SECRET/v' });
  });
});

describe('generated basemap presets', () => {
  it('regenerating gives no diff', () => {
    const root = resolve(__dirname, '../..');
    const out = join(mkdtempSync(join(tmpdir(), 'basemap-presets-')), 'basemap-presets.js');
    execFileSync('node', ['packages/contracts/scripts/bundle-basemap-presets.mjs', out], { cwd: root });
    expect(readFileSync(out, 'utf8')).toBe(readFileSync(join(root, 'assets/generated/basemap-presets.js'), 'utf8'));
  }, 60000);
});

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

describe('basemap loader registry', () => {
  it('finds the built-in raster loader', () => {
    expect(getBasemapLoader({ type: 'raster', tiles: 't' })).toBeDefined();
  });

  it('puts a registered loader on the basemap-loader extension point and picks the first that can load', () => {
    const first = { canLoad: (c: any) => c.type === 'custom-a', load: vi.fn() };
    const second = { canLoad: (c: any) => c.type === 'custom-a' || c.type === 'custom-b', load: vi.fn() };
    registerBasemapLoader(first as any);
    registerBasemapLoader(second as any);
    const registered = mapRegistry(getSiteInstance()).extensions('basemap-loader');
    expect(registered).toContain(first);
    expect(registered).toContain(second);
    expect(getBasemapLoader({ type: 'custom-a' } as any)).toBe(first);
    expect(getBasemapLoader({ type: 'custom-b' } as any)).toBe(second);
    expect(getBasemapLoader({ type: 'nothing' } as any)).toBeUndefined();
  });
});

describe('loadOverlay', () => {
  it('sends geojson-extrusion to its handler', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ type: 'FeatureCollection', features: [] }) })));
    const { map, calls } = fakeMap();
    const result = await loadOverlay(map, { id: 'ex', label: 'Ex', config: { type: 'geojson-extrusion', url: 'u' } });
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
    await loadOverlay(map, { id: 'ex', label: 'Ex', config: { type: 'geojson-extrusion', url: 'u', idProperty } } as any);
    vi.unstubAllGlobals();
    handlers.searchresults({ slugs: ['s1'], hashes: ['h1'] });
    const paint = calls.find(c => c.kind === 'paint')!.arg;
    expect(paint[2]).toEqual(['case', ['in', ['get', key], ['literal', expected]], '#e63946', '#d4d4d4']);
  });

  it.each(['raster', 'wms-export', 'unknown-type'])('loads %s as raster', async (type) => {
    const { map, calls } = fakeMap();
    const overlay = { id: 'r', label: 'R', visible: true, config: { type, tiles: 'https://t/{z}' } } as any;
    await loadOverlay(map, overlay);
    expect(calls.find(c => c.kind === 'source')?.arg.spec).toMatchObject({ type: 'raster', tiles: ['https://t/{z}'] });
    expect(calls.find(c => c.kind === 'layer')?.arg).toMatchObject({ type: 'raster', layout: { visibility: 'visible' } });
  });

  it('uses a plugin handler registered for a new type', async () => {
    const load = vi.fn(async () => ({ layerId: 'l', sourceId: 's' }));
    mapRegistry(getSiteInstance()).extend('overlay-type', { type: 'historic', load } as any);
    const { map } = fakeMap();
    const overlay = { id: 'h', label: 'H', config: { type: 'historic' } } as any;
    expect(await loadOverlay(map, overlay)).toEqual({ layerId: 'l', sourceId: 's' });
    expect(load).toHaveBeenCalledWith(map, overlay);
  });
});
