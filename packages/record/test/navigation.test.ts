// @vitest-environment jsdom
import type { NavigationContext } from '@starches/contracts/runtime';
import { getSiteInstance } from '@starches/core/page';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NavigationController, type SearchContext } from '../src/navigation';

const saved = vi.hoisted(() => ({ context: null as NavigationContext | null, save: vi.fn() }));
vi.mock('../../core/src/page/index.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadManifest: async () => ({ buildId: 'b1' }),
  getNavigationContext: async () => ({ load: () => saved.context, save: saved.save }),
}));

const search: SearchContext = {
  getSearchParams: async () => ({ searchTerm: 'castle', searchFilters: { type: ['Fort'] } }),
  makeSearchQuery: async (path, params) => `${path}?searchTerm=${params?.searchTerm}`,
  getAssetUrlWithContext: async ({ slug }) => `/asset/?slug=${slug}&searchTerm=castle`,
  writeLastViewed: () => {},
};

// A connected host: it starts each controller as it is added.
function host() {
  return {
    addController: (controller: { hostConnected?(): void }) => controller.hostConnected?.(),
    removeController: () => {},
    requestUpdate: () => {},
    updateComplete: Promise.resolve(true),
  };
}

const context = (position: number): NavigationContext => ({ source: 'test', buildId: 'b1', refs: ['a', 'b', 'c'], position, slug: ['a', 'b', 'c'][position], backUrl: '/search/?searchTerm=castle' });

describe('NavigationController', () => {
  beforeEach(() => {
    document.body.innerHTML = '<a class="back-link" href="/search/">Back</a><a class="back-link" href="/other/">Home</a>';
    saved.context = null;
    saved.save.mockReset();
    getSiteInstance().provide('navigation:test', async (ref: string) => ({ slug: ref, title: ref.toUpperCase() }));
  });

  it('gives the pager its neighbours and position, with links that keep the search', async () => {
    saved.context = context(1);
    const setNavigation = vi.fn();
    await new NavigationController(host(), search, setNavigation).setupAssetNavigation({ id: 'r', slug: 'b' });
    expect(setNavigation).toHaveBeenCalledWith({
      position: 2,
      total: 3,
      prevHref: '/asset/?slug=a&searchTerm=castle',
      nextHref: '/asset/?slug=c&searchTerm=castle',
      trail: { term: 'castle', filters: { type: ['Fort'] }, area: false, backHref: '/search/' },
    });
  });

  it('saves the new position when the person follows next', async () => {
    saved.context = context(1);
    const controller = new NavigationController(host(), search, () => {});
    await controller.setupAssetNavigation({ id: 'r', slug: 'b' });
    document.body.insertAdjacentHTML('beforeend', '<a rel="next" href="#">Next</a>');
    document.querySelector<HTMLAnchorElement>('a[rel="next"]')!.click();
    expect(saved.save).toHaveBeenCalledWith({ ...context(1), position: 2, slug: 'c' });
    controller.hostDisconnected();
  });

  it('gives only the trail when the record was not opened from a list', async () => {
    const setNavigation = vi.fn();
    await new NavigationController(host(), search, setNavigation).setupAssetNavigation({ id: 'r', slug: 'b' });
    expect(setNavigation).toHaveBeenCalledWith({ trail: { term: 'castle', filters: { type: ['Fort'] }, area: false, backHref: '/search/' } });
  });

  it('points a back link at the page the person came from, and the others at the search', async () => {
    saved.context = context(1);
    await new NavigationController(undefined, search, () => {}).setupBackLinks();
    const hrefs = [...document.querySelectorAll<HTMLAnchorElement>('a.back-link')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/search/?searchTerm=castle', '/other/?searchTerm=castle']);
  });
});
