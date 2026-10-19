import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// debug.ts imports Hugo's @params, which does not exist outside a Hugo build.
vi.mock('../debug', () => ({ debug: () => {}, debugWarn: () => {}, debugError: () => {} }));

let getSearchParams: typeof import('../searchContext').getSearchParams;
let makeSearchQuery: typeof import('../searchContext').makeSearchQuery;

// updateParamsFromURL is not exported, so it is read through getSearchParams.
async function paramsFor(query: string) {
  window.history.replaceState({}, '', `/search/${query}`);
  return getSearchParams();
}

beforeAll(async () => {
  (window as any).STARCHES_BASE_CONFIGURATION = JSON.stringify({ allowSearchContext: false });
  ({ getSearchParams, makeSearchQuery } = await import('../searchContext'));
  window.dispatchEvent(new Event('DOMContentLoaded'));
});

beforeEach(() => {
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
