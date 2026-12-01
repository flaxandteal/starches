// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { normaliseConfig } from '@starches/hugo-adapter/config';

let resetSearchContextForTests: typeof import('../src/page/search-context').resetSearchContextForTests;
let getSearchParams: typeof import('../src/page/search-context').getSearchParams;
let makeSearchQuery: typeof import('../src/page/search-context').makeSearchQuery;
let getAssetUrlWithContext: typeof import('../src/page/search-context').getAssetUrlWithContext;
let updateSearchParams: typeof import('../src/page/search-context').updateSearchParams;
let readLastViewed: typeof import('../src/page/search-context').readLastViewed;
let writeLastViewed: typeof import('../src/page/search-context').writeLastViewed;

// updateParamsFromURL is not exported, so it is read through getSearchParams.
async function paramsFor(query: string) {
  window.history.replaceState({}, '', `/search/${query}`);
  return getSearchParams();
}

beforeAll(async () => {
  (window as any).STARCHES_BASE_CONFIGURATION = JSON.stringify({ allowSearchContext: true });
  ({ resetSearchContextForTests, updateSearchParams, getSearchParams, makeSearchQuery, getAssetUrlWithContext, readLastViewed, writeLastViewed } = await import('../src/page/search-context'));
  (await import('@starches/core/page')).startConfig(normaliseConfig);
  window.dispatchEvent(new Event('DOMContentLoaded'));
});

beforeEach(() => {
  resetSearchContextForTests();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/search/');
});

describe('URL params round trip through makeSearchQuery and getSearchParams', () => {
  const polygon = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const cases: [string, Record<string, unknown>][] = [
    ['searchTerm', { searchTerm: 'castle' }],
    ['searchFilters', { searchFilters: { Type: ['Fort'] } }],
    ['geoBounds', { geoBounds: [-6.5, 54.1, -5.5, 55.2] }],
    ['selectionPolygon', { selectionPolygon: polygon }]
  ];

  it.each(cases)('%s', async (name, params) => {
    const query = await makeSearchQuery('/search/', params);
    expect(new URL(query, 'http://x').searchParams.has(name)).toBe(true);
    expect(await paramsFor(query.slice('/search/'.length))).toMatchObject(params);
  });

  it('writes all four public param names', async () => {
    const query = await makeSearchQuery('/search/', {
      searchTerm: 'a',
      searchFilters: { T: ['b'] },
      geoBounds: [1, 2, 3, 4],
      selectionPolygon: polygon
    } as any);
    expect([...new URL(query, 'http://x').searchParams.keys()].sort()).toEqual(
      ['geoBounds', 'searchFilters', 'searchTerm', 'selectionPolygon']
    );
  });
});

describe('searchTerm validation', () => {
  it("rejects the literal 'null'", async () => {
    expect((await paramsFor('?searchTerm=null')).searchTerm).toBeUndefined();
  });

  it('accepts ordinary terms', async () => {
    expect((await paramsFor('?searchTerm=old%20castle')).searchTerm).toBe('old castle');
  });

  it('accepts accents and punctuation', async () => {
    expect((await paramsFor('?searchTerm=D%C3%BAn%20%26%20a%3Cb%3F!')).searchTerm).toBe('Dún & a<b?!');
  });
});

describe('malformed geoBounds', () => {
  it('ignores geoBounds containing characters outside the allowed set', async () => {
    const params = await paramsFor('?geoBounds=%3Cscript%3E');
    expect(params.geoBounds).toBeUndefined();
  });

  it('drops broken JSON made of allowed characters', async () => {
    expect((await paramsFor('?geoBounds=%5B1%2C2')).geoBounds).toBeUndefined();
  });

  it('drops broken searchFilters JSON', async () => {
    expect((await paramsFor('?searchFilters=%7B%22a%22')).searchFilters).toBeUndefined();
  });

  it('drops broken selectionPolygon JSON', async () => {
    expect((await paramsFor('?selectionPolygon=%7B%22type%22%3A')).selectionPolygon).toBeUndefined();
  });

  it('keeps valid sibling params', async () => {
    const params = await paramsFor('?searchTerm=x&geoBounds=%5B1%2C2');
    expect(params.searchTerm).toBe('x');
    expect(params.geoBounds).toBeUndefined();
  });
});

describe('asset links and last viewed', () => {
  it('getAssetUrlWithContext puts the slug in the URL with the search params', async () => {
    window.history.replaceState({}, '', '/asset/?searchTerm=castle');
    const url = new URL(await getAssetUrlWithContext({ slug: 'my_slug' }), 'http://x');
    expect(url.pathname).toBe('/asset');
    expect(url.searchParams.get('slug')).toBe('my_slug');
    expect(url.searchParams.get('searchTerm')).toBe('castle');
  });

  it('readLastViewed reads a pair and a legacy plain slug, and clears it', () => {
    writeLastViewed({ id: 'X', slug: 'a' });
    expect(readLastViewed()).toEqual({ id: 'X', slug: 'a' });
    expect(sessionStorage.getItem('lastViewedAsset')).toBeNull();
    sessionStorage.setItem('lastViewedAsset', 'old_slug');
    expect(readLastViewed()).toEqual({ id: null, slug: 'old_slug' });
    expect(readLastViewed()).toBeNull();
  });
});

describe('updateSearchParams history entries', () => {
  const bounds = [1, 2, 3, 4];
  const boundsUrl = '/search/?geoBounds=' + encodeURIComponent(JSON.stringify(bounds));

  it('pushes an entry when the term changes', async () => {
    window.history.replaceState({}, '', boundsUrl);
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    await updateSearchParams({ searchTerm: 'castle', geoBounds: bounds } as any);
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it('replaces the entry when only the bounds change', async () => {
    window.history.replaceState({}, '', '/search/?searchTerm=castle');
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    await updateSearchParams({ searchTerm: 'castle', geoBounds: bounds } as any);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it('replaces the entry on a map move with an accented term', async () => {
    window.history.replaceState({}, '', '/search/?searchTerm=' + encodeURIComponent('Dún Laoghaire'));
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    await updateSearchParams({ searchTerm: 'Dún Laoghaire', geoBounds: bounds } as any);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it('does nothing when the params match the URL', async () => {
    window.history.replaceState({}, '', boundsUrl);
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    await updateSearchParams({ geoBounds: [...bounds] } as any);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it('writes the new term to the URL and adds no entry when it is applied again', async () => {
    await updateSearchParams({ searchTerm: 'castle' } as any);
    expect(window.location.search).toBe('?searchTerm=castle');
    const push = vi.spyOn(history, 'pushState');
    await updateSearchParams({ searchTerm: 'castle' } as any);
    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
  });

  it('writes the new bounds to the URL on a map move', async () => {
    window.history.replaceState({}, '', '/search/?searchTerm=castle');
    await updateSearchParams({ searchTerm: 'castle', geoBounds: bounds } as any);
    expect(new URL(window.location.href).searchParams.get('geoBounds')).toBe(JSON.stringify(bounds));
  });
});
