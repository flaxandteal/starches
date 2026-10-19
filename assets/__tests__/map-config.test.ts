import { describe, expect, it, vi } from 'vitest';

vi.mock('maplibre-gl', () => ({ Map: class {}, Marker: class {} }));

import { substituteApiKeys, type MapConfig } from '../map-config';
import { buildIconConfig } from '../map-icons';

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
