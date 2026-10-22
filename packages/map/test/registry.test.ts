import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';
import { createRegistry, mapRegistry } from '../src/registry.js';

describe('registry', () => {
  it('keeps registration order', () => {
    const registry = createRegistry();
    const a = { id: 'a', run: vi.fn() };
    const b = { id: 'b', run: vi.fn() };
    registry.extend('detail-action', a);
    registry.extend('detail-action', b);
    expect(registry.extensions('detail-action')).toEqual([a, b]);
  });

  it('returns an empty list for an unused point', () => {
    expect(createRegistry().extensions('map-control')).toEqual([]);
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
