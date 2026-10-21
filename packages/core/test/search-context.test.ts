import { describe, expect, it, vi } from 'vitest';
import { createSearchContext } from '../src/search-context.js';

const KEY = 'test_search_context';
const ref = (slug: string) => ({ id: null, slug });

function setup(search: string, stored?: unknown, persist = true) {
  const data = new Map<string, string>();
  if (stored !== undefined) data.set(KEY, typeof stored === 'string' ? stored : JSON.stringify(stored));
  const storage = {
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => { data.set(k, v); })
  };
  const state = { search };
  const onError = vi.fn();
  const ctx = createSearchContext({ storage, storageKey: KEY, currentSearch: () => state.search, persist, onError });
  return { ctx, storage, state, data, onError };
}

const saved = { resultIds: [ref('a'), ref('b')], searchParams: { searchTerm: 'castle' }, timestamp: 5 };

describe('createSearchContext', () => {
  it('ignores storage without URL params', async () => {
    const { ctx, storage } = setup('', saved);
    expect((await ctx.loadContext()).resultIds).toEqual([]);
    expect(storage.getItem).not.toHaveBeenCalled();
  });

  it('restores storage when the URL has search params', async () => {
    const { ctx } = setup('?searchTerm=castle', saved);
    expect(await ctx.loadContext()).toMatchObject({ resultIds: [ref('a'), ref('b')], searchParams: { searchTerm: 'castle' } });
  });

  it('restores storage saved with empty filters and null bounds', async () => {
    const stored = { ...saved, searchParams: { searchTerm: 'castle', searchFilters: {}, geoBounds: null } };
    const { ctx } = setup('?searchTerm=castle', stored);
    expect((await ctx.loadContext()).resultIds).toEqual([ref('a'), ref('b')]);
  });

  it('restores storage when the URL has only focusResult', async () => {
    const { ctx } = setup('?focusResult=a', saved);
    expect((await ctx.loadContext()).resultIds).toHaveLength(2);
  });

  it('lets URL params override storage', async () => {
    const { ctx } = setup('?searchTerm=fort', saved);
    const loaded = await ctx.loadContext();
    expect(loaded.searchParams.searchTerm).toBe('fort');
    expect(loaded.resultIds).toEqual([]);
  });

  it('maps legacy slug strings to refs', async () => {
    const { ctx } = setup('?searchTerm=castle', { ...saved, resultIds: ['a', 'b'] });
    expect((await ctx.loadContext()).resultIds).toEqual([ref('a'), ref('b')]);
  });

  it('url-only mode never reads or writes storage', async () => {
    const { ctx, storage } = setup('?searchTerm=castle', saved, false);
    expect(await ctx.loadContext()).toMatchObject({ resultIds: [], searchParams: { searchTerm: 'castle' } });
    ctx.saveSearchResults([ref('x')], {});
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('survives storage that throws', async () => {
    const { ctx, storage, onError } = setup('?searchTerm=castle');
    storage.getItem.mockImplementation(() => { throw new Error('denied'); });
    storage.setItem.mockImplementation(() => { throw new Error('full'); });
    expect((await ctx.loadContext()).searchParams.searchTerm).toBe('castle');
    ctx.saveSearchResults([ref('x')], {});
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('survives corrupt stored JSON', async () => {
    const { ctx, onError } = setup('?searchTerm=castle', '{nope');
    expect((await ctx.loadContext()).resultIds).toEqual([]);
    expect(onError).toHaveBeenCalledOnce();
  });

  it('saves then loads', async () => {
    const { ctx, data } = setup('?searchTerm=castle');
    ctx.saveSearchResults([ref('a')], { searchTerm: 'castle' });
    expect(JSON.parse(data.get(KEY)!).resultIds).toEqual([ref('a')]);
    expect((await ctx.loadContext()).resultIds).toEqual([ref('a')]);
  });

  it('reads storage once for the same query string and again for a new one', async () => {
    const { ctx, storage, state } = setup('?searchTerm=castle', saved);
    await ctx.loadContext();
    await ctx.loadContext();
    await ctx.loadContext();
    expect(storage.getItem).toHaveBeenCalledTimes(1);
    state.search = '?searchTerm=castle&focusResult=a';
    await ctx.loadContext();
    expect(storage.getItem).toHaveBeenCalledTimes(2);
  });

  it('reads storage again after a save', async () => {
    const { ctx, storage } = setup('?searchTerm=castle', saved);
    await ctx.loadContext();
    ctx.saveSearchResults([ref('z')], { searchTerm: 'castle' });
    expect((await ctx.loadContext()).resultIds).toEqual([ref('z')]);
    expect(storage.getItem).toHaveBeenCalledTimes(2);
  });
});
