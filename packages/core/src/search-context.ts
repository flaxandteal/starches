import type { SearchContext, SearchParams } from '@starches/contracts/runtime';
import { parseSearchParams } from './url-params.js';

export interface SearchContextOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  storageKey: string;
  currentSearch: () => string;
  /** When false the context lives in the URL only and storage is never touched. */
  persist: boolean;
  onError?: (message: string, error: unknown) => void;
}

const RESTORE_PARAMS = ['searchTerm', 'searchFilters', 'geoBounds', 'selectionPolygon', 'focusResult'];

function emptyContext(): SearchContext {
  return { resultIds: [], searchParams: {}, timestamp: 0 };
}

/**
 * Search context backed by a query string and optional storage. The context is parsed once per
 * distinct query string; saving drops the cache so the next load merges storage and URL as before.
 */
export function createSearchContext(options: SearchContextOptions) {
  const { storage, storageKey, currentSearch, persist, onError } = options;
  let cached: { search: string; context: SearchContext } | null = null;

  function readStored(search: string): SearchContext | undefined {
    const urlParams = new URLSearchParams(search);
    if (!RESTORE_PARAMS.some((name) => urlParams.get(name))) return undefined;
    try {
      const text = storage?.getItem(storageKey);
      if (!text) return undefined;
      const stored = JSON.parse(text);
      // Contexts saved by the previous release hold plain slug strings
      stored.resultIds = (stored.resultIds ?? []).map(
        (entry: string | { id: string | null; slug: string }) => typeof entry === 'string' ? { id: null, slug: entry } : entry
      );
      return stored;
    } catch (error) {
      onError?.('Error loading search context from storage', error);
      return undefined;
    }
  }

  function parse(search: string): SearchContext {
    const stored = persist ? readStored(search) : undefined;
    const [searchParams, changed] = parseSearchParams(search, stored?.searchParams);
    if (stored && !changed) return stored;
    const context = emptyContext();
    context.searchParams = searchParams;
    return context;
  }

  async function loadContext(): Promise<SearchContext> {
    const search = currentSearch();
    if (cached?.search !== search) cached = { search, context: parse(search) };
    return cached.context;
  }

  function saveContext(context: SearchContext): void {
    cached = null;
    if (!persist) return;
    try {
      storage?.setItem(storageKey, JSON.stringify(context));
    } catch (error) {
      onError?.('Error saving search context to storage', error);
    }
  }

  function saveSearchResults(ids: SearchContext['resultIds'], params: SearchParams): void {
    saveContext({ resultIds: ids, searchParams: { ...params }, timestamp: Date.now() });
  }

  function reset(): void {
    cached = null;
  }

  return { loadContext, saveContext, saveSearchResults, reset };
}
