import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';
import { createRegistry, mapRegistry } from '../src/registry.js';

describe('registry', () => {
  it('keeps registration order', () => {
    const registry = createRegistry();
    const a = { type: 'a', load: vi.fn() };
    const b = { type: 'b', load: vi.fn() };
    registry.extend('overlay-type', a);
    registry.extend('overlay-type', b);
    expect(registry.extensions('overlay-type')).toEqual([a, b]);
  });

  it('returns an empty list for an unused point', () => {
    expect(createRegistry().extensions('map-feature')).toEqual([]);
  });
});

describe('mapRegistry', () => {
  it('shares one registry per instance, so a loader registered first is seen later', () => {
    const instance = createSiteInstance();
    const loader = { canLoad: () => true, load: vi.fn() };
    mapRegistry(instance).extend('basemap-loader', loader as never);
    expect(mapRegistry(instance).extensions('basemap-loader')).toEqual([loader]);
  });

  it('keeps instances apart and provides the registry', async () => {
    const one = createSiteInstance();
    const registry = mapRegistry(one);
    expect(mapRegistry(createSiteInstance())).not.toBe(registry);
    expect(await one.get('mapRegistry')).toBe(registry);
  });
});
