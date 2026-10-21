import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../debug', () => ({ debug: () => {}, debugWarn: () => {}, debugError: () => {} }));

import { brand } from '../generated/brand';

const CONTEXT_KEY = `${brand.slug}_search_context`;

let resetSearchContextForTests: typeof import('../searchContext').resetSearchContextForTests;
let getSearchParams: typeof import('../searchContext').getSearchParams;
let makeSearchQuery: typeof import('../searchContext').makeSearchQuery;
let getNavigation: typeof import('../searchContext').getNavigation;
let getAssetUrlWithContext: typeof import('../searchContext').getAssetUrlWithContext;
let updateSearchParams: typeof import('../searchContext').updateSearchParams;
let readLastViewed: typeof import('../searchContext').readLastViewed;
let writeLastViewed: typeof import('../searchContext').writeLastViewed;

// updateParamsFromURL is not exported, so it is read through getSearchParams.
async function paramsFor(query: string) {
  window.history.replaceState({}, '', `/search/${query}`);
  return getSearchParams();
}

beforeAll(async () => {
  (window as any).STARCHES_BASE_CONFIGURATION = JSON.stringify({ allowSearchContext: true });
  ({ resetSearchContextForTests, updateSearchParams, getSearchParams, makeSearchQuery, getNavigation, getAssetUrlWithContext, readLastViewed, writeLastViewed } = await import('../searchContext'));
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

  it("pins the regex range quirk: '-: admits ( ) + , / but not <", async () => {
    expect((await paramsFor('?searchTerm=a%2Bb(c)')).searchTerm).toBe('a+b(c)');
    expect((await paramsFor('?searchTerm=a%3Cb')).searchTerm).toBeUndefined();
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

describe('stored result pairs', () => {
  // The stored search params must match the URL's, or the context is discarded as stale
  function saveContext(resultIds: unknown[]) {
    sessionStorage.setItem(CONTEXT_KEY, JSON.stringify({ resultIds, searchParams: { searchTerm: 'x' }, timestamp: 1 }));
    window.history.replaceState({}, '', '/asset/?searchTerm=x');
  }

  it('getNavigation matches by id after a rebuild changed the slug', async () => {
    saveContext([{ id: 'W', slug: 'z' }, { id: 'X', slug: 'a_2' }, { id: 'Y', slug: 'b' }]);
    const nav = await getNavigation({ id: 'X', slug: 'a_3' });
    expect(nav).toEqual({ prev: { id: 'W', slug: 'z' }, next: { id: 'Y', slug: 'b' }, position: 2, total: 3 });
  });

  it('reads a context saved with slug strings', async () => {
    saveContext(['one', 'two', 'three']);
    const nav = await getNavigation({ id: 'X', slug: 'two' });
    expect(nav).toEqual({ prev: { id: null, slug: 'one' }, next: { id: null, slug: 'three' }, position: 2, total: 3 });
  });

  it('does not substring-match ids', async () => {
    saveContext([{ id: 'abcdef', slug: 'one' }, { id: 'ghi', slug: 'two' }]);
    expect(await getNavigation({ id: 'abc', slug: 'other' })).toEqual({ prev: null, next: null });
  });

  it('getAssetUrlWithContext puts the slug in the URL with the search params', async () => {
    window.history.replaceState({}, '', '/asset/?searchTerm=castle');
    sessionStorage.setItem(CONTEXT_KEY, JSON.stringify({ resultIds: [], searchParams: { searchTerm: 'castle' }, timestamp: 1 }));
    const url = new URL(await getAssetUrlWithContext({ id: 'X', slug: 'my_slug' }), 'http://x');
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
