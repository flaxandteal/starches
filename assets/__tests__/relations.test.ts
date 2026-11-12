import { brand } from '@starches/contracts/runtime';
import { createSiteInstance } from '@starches/core';
import { describe, expect, it, vi } from 'vitest';

describe('relations-entry', () => {
  const load = async (relations: unknown) => {
    vi.resetModules();
    const instance = createSiteInstance();
    const provider = { related: vi.fn() };
    vi.doMock('../managers', () => ({ getSiteInstance: () => instance }));
    vi.doMock('../config-block', () => ({ readConfigBlock: () => (relations ? { relations } : {}) }));
    vi.doMock(`${brand.npmScope}/ros-madair`, () => ({ createRelations: () => provider }));
    await import('../relations-entry');
    return { instance, provider };
  };

  it('provides the relations provider when the config enables it', async () => {
    const { instance, provider } = await load({ wasmModule: 'w', indexBaseUrl: 'i', rdfBaseUri: 'r' });
    expect(await instance.get('relations')).toBe(provider);
  });

  it('provides undefined when the config has no relations', async () => {
    const { instance } = await load(undefined);
    expect(await instance.get('relations')).toBeUndefined();
  });
});
