import { atom, computed } from 'nanostores';
import type { Search, SearchFilters, SearchOutcome, SearchResult } from './search.js';

/** Each filter's values and how many results have each, as Pagefind reports them. */
export type FilterCounts = Record<string, Record<string, number>>;

/** The search page's state, shared by its components, the map glue and site plugins. */
export const searchStore = {
  term: atom(''),
  filters: atom<SearchFilters>({}),
  available: atom<FilterCounts>({}),
  results: atom<SearchResult[]>([]),
  total: atom<number | undefined>(undefined),
  loading: atom(false),
  selectedId: atom<string | undefined>(undefined),
  focusId: atom<string | undefined>(undefined),
};

export const resultIds = computed(searchStore.results, (results) => results.map((result) => result.id));

/** Selects one value of a filter, or every value when `value` is undefined; a filter holds one value at a time. */
export function setFilter(name: string, value: string | undefined): void {
  searchStore.filters.set({ ...searchStore.filters.get(), [name]: value === undefined ? [] : [value] });
}

let latest = 0;

/** Runs `search` on the store's term and filters and writes what it finds; undefined when a newer search has started since. */
export async function runSearch(search: Search, options: { zoom?: number; polygon?: unknown }): Promise<SearchOutcome | undefined> {
  const mine = ++latest;
  searchStore.loading.set(true);
  try {
    const outcome = await search.run(searchStore.term.get(), { filters: searchStore.filters.get() }, options);
    if (mine !== latest) return undefined;
    searchStore.results.set(outcome.results);
    searchStore.total.set(outcome.unfilteredResultCount);
    // A map-only search reports no filter counts, so the last text search's counts stay.
    if (outcome.filters && Object.keys(outcome.filters).length) searchStore.available.set(outcome.totalFilters ?? outcome.filters);
    return outcome;
  } finally {
    if (mine === latest) searchStore.loading.set(false);
  }
}
