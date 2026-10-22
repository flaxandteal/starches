import { createSiteInstance } from '@starches/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAndRenderRelations } from '../relations';
import type { Relation } from '../relations';

const relation: Relation = {
  predicate: 'has part',
  resourceId: 'r1',
  slug: 'the-slug',
  name: 'Related thing',
  direction: 'outgoing',
  graphId: 'g1',
};

const providerOf = (related: () => Promise<Relation[]>) => ({ related: vi.fn(related) });

beforeEach(() => {
  document.body.innerHTML = `
    <div id="related-resources-accordion" hidden></div>
    <div id="related-resources-banner" hidden>
      <button class="related-resources-banner__toggle" aria-expanded="false"></button>
      <span class="related-resources-banner__count"></span>
      <div id="related-resources-banner__content" hidden></div>
    </div>`;
});

describe('loadAndRenderRelations', () => {
  it('renders the accordion in public view, with the resolved model name', async () => {
    const provider = providerOf(async () => [{ ...relation, modelName: undefined }]);
    await loadAndRenderRelations('abc', provider, true, (id) => (id === 'g1' ? 'Building' : undefined));
    expect(provider.related).toHaveBeenCalledWith('abc');
    const accordion = document.getElementById('related-resources-accordion')!;
    expect(accordion.textContent).toContain('Linked Resources (1)');
    expect(accordion.textContent).toContain('has part (Building):');
    expect(accordion.querySelector('a')!.getAttribute('href')).toBe('?slug=the-slug');
  });

  it('renders the banner outside public view', async () => {
    await loadAndRenderRelations('abc', providerOf(async () => [relation]), false);
    const banner = document.getElementById('related-resources-banner')!;
    expect(banner.hasAttribute('hidden')).toBe(false);
    expect(banner.querySelector('.related-resources-banner__count')!.textContent).toBe('(1)');
    expect(banner.querySelector('a')!.getAttribute('href')).toBe('?slug=the-slug&full=true');
    expect(document.getElementById('related-resources-accordion')!.children).toHaveLength(0);
  });

  it('hides the banner when there are no relations', async () => {
    await loadAndRenderRelations('abc', providerOf(async () => []), false);
    expect(document.getElementById('related-resources-banner')!.hasAttribute('hidden')).toBe(true);
  });

  it('hides the banner when the provider rejects', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await loadAndRenderRelations('abc', providerOf(() => Promise.reject(new Error('boom'))), false);
    expect(document.getElementById('related-resources-banner')!.hasAttribute('hidden')).toBe(true);
  });
});

describe('relations-entry', () => {
  const load = async (relations: unknown) => {
    vi.resetModules();
    const instance = createSiteInstance();
    const provider = { related: vi.fn() };
    vi.doMock('../managers', () => ({ getSiteInstance: () => instance }));
    vi.doMock('../config-block', () => ({ readConfigBlock: () => (relations ? { relations } : {}) }));
    vi.doMock('../../packages/ros-madair/src/index', () => ({ createRelations: () => provider }));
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
