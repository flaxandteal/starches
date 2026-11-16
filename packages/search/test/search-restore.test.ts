// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { searchStore } from '@starches/pagefind/store';
import { restoreFromUrl } from '../src/search';

vi.mock('/packages/pagefind/src/page/pagefind.ts', () => ({ loadPagefind: vi.fn(), mountSearchUi: vi.fn() }));

describe('restoreFromUrl', () => {
  it('puts the term and every filter from the URL in the store', async () => {
    const filters = { tags: ['nihr'], designations: ['listed'] };
    window.history.replaceState({}, '', `/search/?searchTerm=mill&searchFilters=${encodeURIComponent(JSON.stringify(filters))}`);
    expect(await restoreFromUrl()).toEqual({ term: 'mill', searchFilters: filters });
    expect(searchStore.term.get()).toBe('mill');
    expect(searchStore.filters.get()).toEqual(filters);
  });

  it('restores a filter value containing an ampersand', async () => {
    const filters = { Type: ['Commercial, Financial & Professional'] };
    window.history.replaceState({}, '', `/search/?searchFilters=${encodeURIComponent(JSON.stringify(filters))}`);
    await restoreFromUrl();
    expect(searchStore.filters.get()).toEqual(filters);
  });
});
