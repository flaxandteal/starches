import { describe, expect, it } from 'vitest';
import { SEARCH_URL_PARAMS, buildSearchUrl, parseSearchParams } from '../src/url-params.js';

const polygon = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } as GeoJSON.Polygon;
const parse = (search: string) => parseSearchParams(search)[0];

describe('round trip through buildSearchUrl and parseSearchParams', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['searchTerm', { searchTerm: 'castle' }],
    ['searchFilters', { searchFilters: { Type: ['Fort'] } }],
    ['geoBounds', { geoBounds: [-6.5, 54.1, -5.5, 55.2] }],
    ['selectionPolygon', { selectionPolygon: polygon }]
  ];

  it.each(cases)('%s', (name, params) => {
    const url = buildSearchUrl('/search/', params);
    expect(new URL(url, 'http://x').searchParams.has(name)).toBe(true);
    expect(parse(url.slice('/search/'.length))).toMatchObject(params);
  });

  it('writes all four public param names', () => {
    const url = buildSearchUrl('/search/', {
      searchTerm: 'a', searchFilters: { T: ['b'] }, geoBounds: [1, 2, 3, 4], selectionPolygon: polygon
    });
    expect([...new URL(url, 'http://x').searchParams.keys()].sort()).toEqual([...SEARCH_URL_PARAMS].sort());
  });

  it('keeps the path and writes nothing for empty params', () => {
    expect(buildSearchUrl('/asset/', {})).toBe('/asset/');
  });
});

describe('searchTerm validation', () => {
  it("rejects the literal 'null'", () => {
    expect(parse('?searchTerm=null').searchTerm).toBeUndefined();
  });

  it('accepts ordinary terms', () => {
    expect(parse('?searchTerm=old%20castle').searchTerm).toBe('old castle');
  });

  it.each(['Dún Laoghaire', 'café', 'St. Mary & John', 'where?', 'stop!', 'a<b'])('keeps %s through a round trip', (term) => {
    expect(parse(buildSearchUrl('/search/', { searchTerm: term }).slice('/search/'.length)).searchTerm).toBe(term);
  });

  it('drops a term longer than 256 characters', () => {
    expect(parse('?searchTerm=' + 'a'.repeat(256)).searchTerm).toHaveLength(256);
    expect(parse('?searchTerm=' + 'a'.repeat(257)).searchTerm).toBeUndefined();
  });
});

describe('whitelists and malformed JSON', () => {
  it('ignores geoBounds with characters outside the allowed set', () => {
    expect(parse('?geoBounds=%3Cscript%3E').geoBounds).toBeUndefined();
  });

  it('drops broken JSON made of allowed characters and warns', () => {
    const warnings: string[] = [];
    const [params] = parseSearchParams('?geoBounds=%5B1%2C2', {}, false, m => warnings.push(m));
    expect(params.geoBounds).toBeUndefined();
    expect(warnings).toEqual(['Ignoring malformed JSON in URL parameter geoBounds']);
  });

  it.each(['[1,2]', '{}', '1', '[1,2,3,"4"]', '[1,2,3,null]'])('drops geoBounds %s that are not four numbers, and warns', (bounds) => {
    const warnings: string[] = [];
    const [params] = parseSearchParams('?geoBounds=' + encodeURIComponent(bounds), {}, false, m => warnings.push(m));
    expect(params.geoBounds).toBeUndefined();
    expect(warnings).toEqual(['Ignoring geoBounds that are not four numbers']);
  });

  it('drops a selectionPolygon that is not a polygon', () => {
    expect(parse('?selectionPolygon=' + encodeURIComponent('{"type":"Point","coordinates":[0,0]}')).selectionPolygon).toBeUndefined();
    expect(parse('?selectionPolygon=%7B%7D').selectionPolygon).toBeUndefined();
  });

  it('drops broken searchFilters and selectionPolygon JSON', () => {
    expect(parse('?searchFilters=%7B%22a%22').searchFilters).toBeUndefined();
    expect(parse('?selectionPolygon=%7B%22type%22%3A').selectionPolygon).toBeUndefined();
  });

  it('keeps filter values with characters outside the old allow-list, such as &', () => {
    const filters = { Type: ['Commercial, Financial & Professional'] };
    expect(parse('?searchFilters=' + encodeURIComponent(JSON.stringify(filters))).searchFilters).toEqual(filters);
  });

  it('drops searchFilters that are not an object', () => {
    expect(parse('?searchFilters=%5B%22a%22%5D').searchFilters).toBeUndefined();
    expect(parse('?searchFilters=null').searchFilters).toBeUndefined();
  });

  it('keeps only searchFilters values that are lists of strings, and warns about the rest', () => {
    const warnings: string[] = [];
    const filters = { type: 'A', period: null, count: [1], p: ['x'] };
    const [params] = parseSearchParams('?searchFilters=' + encodeURIComponent(JSON.stringify(filters)), {}, false, m => warnings.push(m));
    expect(params.searchFilters).toEqual({ p: ['x'] });
    expect(warnings).toHaveLength(3);
    expect(parse('?searchFilters=' + encodeURIComponent('{"type":"A"}')).searchFilters).toBeUndefined();
  });

  it('treats empty searchFilters {} as absent', () => {
    expect(parse('?searchFilters=%7B%7D&searchTerm=x').searchFilters).toBeUndefined();
  });

  it('keeps valid sibling params', () => {
    const params = parse('?searchTerm=x&geoBounds=%5B1%2C2');
    expect(params.searchTerm).toBe('x');
    expect(params.geoBounds).toBeUndefined();
  });
});

describe('the changed flag', () => {
  it('is false with no params and compareEmpty off, returning base untouched', () => {
    const base = { searchTerm: 'kept' };
    expect(parseSearchParams('', base)).toEqual([{ searchTerm: 'kept' }, false]);
  });

  it('clears base and reports changed with compareEmpty on', () => {
    const [params, changed] = parseSearchParams('', { searchTerm: 'old' }, true);
    expect(params.searchTerm).toBeUndefined();
    expect(changed).toBe(true);
  });

  it('is false for an equal term and an equal polygon', () => {
    const search = '?searchTerm=x&selectionPolygon=' + encodeURIComponent(JSON.stringify(polygon));
    expect(parseSearchParams(search, { searchTerm: 'x', selectionPolygon: polygon })[1]).toBe(false);
  });

  it('is false for stored empty filters when the URL has none', () => {
    expect(parseSearchParams('?searchTerm=x', { searchTerm: 'x', searchFilters: {} })[1]).toBe(false);
  });

  it('is true for stored non-empty filters when the URL has none', () => {
    expect(parseSearchParams('?searchTerm=x', { searchTerm: 'x', searchFilters: { T: ['a'] } })[1]).toBe(true);
  });

  it('is false for equal filters', () => {
    const search = '?searchFilters=' + encodeURIComponent(JSON.stringify({ T: ['a'] }));
    expect(parseSearchParams(search, { searchFilters: { T: ['a'] } })[1]).toBe(false);
  });

  it('is false for equal bounds', () => {
    expect(parseSearchParams('?geoBounds=%5B1%2C2%2C3%2C4%5D', { geoBounds: [1, 2, 3, 4] })[1]).toBe(false);
  });

  it('is true for different filters and different bounds', () => {
    const filters = '?searchFilters=' + encodeURIComponent(JSON.stringify({ T: ['a'] }));
    expect(parseSearchParams(filters, { searchFilters: { T: ['b'] } })[1]).toBe(true);
    expect(parseSearchParams('?geoBounds=%5B1%2C2%2C3%2C4%5D', { geoBounds: [1, 2, 3, 5] })[1]).toBe(true);
  });
});
