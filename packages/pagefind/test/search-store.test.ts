import { describe, it, expect, beforeEach, vi } from 'vitest';
import { searchStore, resultIds, setFilter, runSearch } from '../src/search-store.js';
import type { Search, SearchOutcome } from '../src/search.js';

const found = (ids: string[], extra: Partial<SearchOutcome> = {}): Search => ({
  run: vi.fn(async () => ({ results: ids.map((id) => ({ id })), covered: false, ...extra })),
});

beforeEach(() => {
  searchStore.term.set('');
  searchStore.filters.set({});
  searchStore.available.set({});
  searchStore.results.set([]);
  searchStore.total.set(undefined);
});

describe('runSearch', () => {
  it('searches with the store term and filters, and writes the results, the total and the id list', async () => {
    searchStore.term.set('mill');
    setFilter('tags', 'nihr');
    const seen: string[][] = [];
    const stop = resultIds.subscribe((ids) => seen.push(ids));
    const search = found(['a', 'b'], { unfilteredResultCount: 9 });

    await runSearch(search, { zoom: 12 });
    stop();

    expect(search.run).toHaveBeenCalledWith('mill', { filters: { tags: ['nihr'] } }, { zoom: 12 });
    expect(seen).toEqual([[], ['a', 'b']]);
    expect(searchStore.total.get()).toBe(9);
    expect(searchStore.loading.get()).toBe(false);
  });

  it('takes the filter counts a text search reports, and keeps them through a map-only search', async () => {
    const counts = { tags: { nihr: 3 } };
    await runSearch(found(['a'], { filters: { tags: { nihr: 1 } }, totalFilters: counts }), {});
    expect(searchStore.available.get()).toEqual(counts);
    await runSearch(found(['b']), {});
    expect(searchStore.available.get()).toEqual(counts);
  });

  it('empties the results when the map is covered', async () => {
    await runSearch(found(['a']), {});
    await runSearch({ run: async () => ({ results: [], covered: true }) }, {});
    expect(resultIds.get()).toEqual([]);
  });

  it('stops loading when the search fails', async () => {
    await expect(runSearch({ run: async () => { throw new Error('fetch failed'); } }, {})).rejects.toThrow('fetch failed');
    expect(searchStore.loading.get()).toBe(false);
  });

  it('a search overtaken by a newer one writes nothing and returns undefined', async () => {
    let finish!: () => void;
    const slow: Search = { run: () => new Promise((resolve) => { finish = () => resolve({ results: [{ id: 'old' }], covered: false }); }) };
    const first = runSearch(slow, {});
    await runSearch(found(['new']), {});
    finish();
    expect(await first).toBeUndefined();
    expect(resultIds.get()).toEqual(['new']);
  });
});

describe('setFilter', () => {
  it('holds one value per filter and clears it with undefined, leaving the others', () => {
    setFilter('tags', 'a');
    setFilter('designations', 'listed');
    setFilter('tags', 'b');
    expect(searchStore.filters.get()).toEqual({ tags: ['b'], designations: ['listed'] });
    setFilter('tags', undefined);
    expect(searchStore.filters.get()).toEqual({ tags: [], designations: ['listed'] });
  });
});
