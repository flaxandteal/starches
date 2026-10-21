import { describe, it, expect, vi } from 'vitest';
import { createSearch, filterByPolygon } from '../src/search.js';

const square = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] };
const located = (id: string, loc: number[]) => ({ id, data: vi.fn(async () => ({ meta: { location: JSON.stringify(loc) } })) });
const pointsOf = (points: Record<string, [number, number]>) => (h: string) => points[h];

describe('filterByPolygon', () => {
  it('reads points from the index without calling data(), dropping outside points and keeping order', async () => {
    const rs = [located('a', [5, 5]), located('b', [50, 50]), located('c', [1, 1])];
    const out = await filterByPolygon(rs, square, pointsOf({ a: [5, 5], b: [50, 50], c: [1, 1] }));
    expect(out.map(r => r.id)).toEqual(['a', 'c']);
    for (const r of rs) expect(r.data).not.toHaveBeenCalled();
  });

  it('falls back to data() for a hash the index lacks', async () => {
    const miss = located('m', [2, 2]);
    const far = located('n', [20, 20]);
    const out = await filterByPolygon([miss, far], square, pointsOf({}));
    expect(out).toEqual([miss]);
    expect(miss.data).toHaveBeenCalledTimes(1);
  });

  it('drops a result whose data() throws or has no location', async () => {
    const bad = { id: 'x', data: vi.fn(async () => { throw new Error('404'); }) };
    const none = { id: 'y', data: vi.fn(async () => ({ meta: {} })) };
    expect(await filterByPolygon([bad, none], square, pointsOf({}))).toEqual([]);
    expect(bad.data).toHaveBeenCalled();
  });
});

const config = { minSearchLength: 3, minSearchZoom: 10, maxMapPoints: 3 };

function setup(over: { ids?: Set<string> | null | false; records?: any[] | null; points?: Record<string, [number, number]> } = {}) {
  const hits = (ids: string[]) => ({ results: ids.map(id => ({ id })), filters: { tags: { a: 1 } } });
  const text = { search: vi.fn(async (_term: string, _settings?: any) => hits(['a', 'b', 'c', 'd'])) };
  const state = { ids: over.ids ?? null, records: over.records ?? null };
  const emit = vi.fn();
  const toResult = vi.fn((r: any) => r);
  const search = createSearch({
    text,
    viewport: { ids: () => state.ids, records: async (onHeader) => { onHeader?.({ featuresCount: 42 }); return state.records; } },
    toResult,
    pointOf: pointsOf(over.points ?? {}),
    config,
    emit,
  });
  return { search, text, state, emit, toResult };
}
const zoomed = { zoom: 12 };

describe('createSearch gate', () => {
  it('covers the map and does not search when zoomed out with a short term', async () => {
    const { search, text, emit } = setup();
    for (const [term, zoom] of [['', 0], ['ab', 5], ['ab', undefined], [undefined, 0]] as const) {
      const out = await search.run(term as any, undefined, { zoom });
      expect(out).toEqual({ results: [], covered: true });
    }
    expect(text.search).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('searches when zoomed in, or when the term is long enough at any zoom', async () => {
    const { search, text } = setup({ records: [{ id: 'm' }] });
    expect((await search.run('', undefined, zoomed)).covered).toBe(false);
    const out = await search.run('church', undefined, { zoom: 2 });
    expect(out.covered).toBe(false);
    expect(text.search).toHaveBeenCalledTimes(1);
  });
});

describe('createSearch text path', () => {
  it('quotes terms of two characters or fewer, stripping existing quotes, and leaves longer ones', async () => {
    const { search, text } = setup();
    await search.run('"ab"', undefined, zoomed);
    expect(text.search.mock.calls[0][0]).toBe('"ab"');
    await search.run('abc', undefined, zoomed);
    expect(text.search.mock.calls[1][0]).toBe('abc');
  });

  it('keeps only results in the viewport hash set, and everything when there is no limit', async () => {
    const { search, state } = setup({ ids: new Set(['b', 'c', 'zz']) });
    expect((await search.run('church', undefined, zoomed)).results.map(r => r.id)).toEqual(['b', 'c']);
    state.ids = null;
    expect((await search.run('church', undefined, zoomed)).results).toHaveLength(3);
    state.ids = new Set();
    expect((await search.run('church', undefined, zoomed)).results).toEqual([]);
  });

  it('reuses the text results while term and filters hold, and re-searches on a change', async () => {
    const { search, text, state } = setup({ ids: new Set(['a', 'b', 'c', 'd']) });
    const tags = (...t: string[]) => ({ filters: { tags: t } });
    await search.run('church', tags('x'), zoomed);
    state.ids = new Set(['a']);
    const again = await search.run('church', tags('x'), zoomed);
    expect(text.search).toHaveBeenCalledTimes(1);
    expect(again.results.map(r => r.id)).toEqual(['a']);
    state.ids = new Set(['a', 'b']);
    expect((await search.run('church', tags('x'), zoomed)).results.map(r => r.id)).toEqual(['a', 'b']);
    await search.run('chapel', tags('x'), zoomed);
    expect(text.search).toHaveBeenCalledTimes(2);
    await search.run('chapel', tags('x', 'y'), zoomed);
    expect(text.search).toHaveBeenCalledTimes(3);
    await search.run('chapel', { filters: { tags: [] } }, zoomed);
    expect(text.search).toHaveBeenCalledTimes(4);
  });

  it('passes the text provider result through with context and counts', async () => {
    const { search } = setup({ ids: new Set(['a', 'b', 'c', 'd']) });
    const settings = { filters: { tags: ['x'] } };
    const out = await search.run('church', settings, zoomed);
    expect(out.filters).toEqual({ tags: { a: 1 } });
    expect(out.context).toEqual({ term: 'church', settings });
  });

  it('caps at maxMapPoints but counts the cap, and emits results once with the capped hashes', async () => {
    const { search, emit } = setup();
    const out = await search.run('church', undefined, zoomed);
    expect(out.results.map(r => r.id)).toEqual(['a', 'b', 'c']);
    expect(out.geofilteredResultCount).toBe(3);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('results', [
      { id: null, slug: 'a' }, { id: null, slug: 'b' }, { id: null, slug: 'c' },
    ]);
  });

  it('filters by the polygon from the index', async () => {
    const { search } = setup({ points: { a: [5, 5], b: [50, 50], c: [1, 1], d: [2, 2] } });
    const out = await search.run('church', undefined, { ...zoomed, polygon: square });
    expect(out.results.map(r => r.id)).toEqual(['a', 'c', 'd']);
  });

  it('falls back to data() for a result the index lacks', async () => {
    const { search, text } = setup({ points: { a: [5, 5] } });
    const d = located('d', [2, 2]);
    text.search.mockResolvedValueOnce({ results: [{ id: 'a' }, d, located('e', [50, 50])] } as any);
    const out = await search.run('church', undefined, { ...zoomed, polygon: square });
    expect(out.results.map(r => r.id)).toEqual(['a', 'd']);
    expect(d.data).toHaveBeenCalledTimes(1);
  });
});

describe('createSearch map-only path', () => {
  const rec = (id: string, tags?: string[], other?: string[]) => ({ id, filters: tags && { tags, other } });

  it('returns the viewport records without text search, with the total from the header', async () => {
    const { search, text, toResult } = setup({ records: [rec('a'), rec('b')] });
    const out = await search.run('', undefined, zoomed);
    expect(out.results.map(r => r.id)).toEqual(['a', 'b']);
    expect(out.unfilteredResultCount).toBe(42);
    expect(text.search).not.toHaveBeenCalled();
    expect(toResult).toHaveBeenCalledTimes(2);
  });

  it('treats a term below minSearchLength as map-only', async () => {
    const { search, text } = setup({ records: [rec('a')] });
    const out = await search.run('ab', undefined, zoomed);
    expect(out.results).toHaveLength(1);
    expect(text.search).not.toHaveBeenCalled();
  });

  it('maps each set of records once', async () => {
    const { search, toResult } = setup({ records: [rec('a'), rec('b')] });
    await search.run('', undefined, zoomed);
    await search.run('', undefined, zoomed);
    expect(toResult).toHaveBeenCalledTimes(2);
  });

  it('ANDs across filters and ORs within one', async () => {
    const { search } = setup({
      records: [rec('a', ['x'], ['p']), rec('b', ['y'], ['p']), rec('c', ['x', 'y'], ['q']), rec('d'), rec('e', ['z'], ['p'])],
    });
    const out = await search.run('', { filters: { tags: ['x', 'y'], other: ['p'] } }, zoomed);
    expect(out.results.map(r => r.id)).toEqual(['a', 'b']);
    const none = await search.run('', { filters: { tags: ['x'], missing: ['p'] } }, zoomed);
    expect(none.results).toEqual([]);
  });

  it('gives no results when there are no bounds', async () => {
    const { search, emit } = setup({ records: null });
    const out = await search.run('', undefined, zoomed);
    expect(out.results).toEqual([]);
    expect(out.geofilteredResultCount).toBe(0);
    expect(emit).toHaveBeenCalledWith('results', []);
  });
});
