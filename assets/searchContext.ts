/**
 * Module for managing search context and navigation between search results.
 * Provides persistent storage for search parameters and results IDs to enable
 * previous/next navigation on detail pages.
 */
import {
  getConfig,
  getSearchContextManager,
  resolveSearchContextManagerWith,
  SearchParams,
  SearchContext,
  ISearchContextManager
} from './managers';
import { debug, debugError, debugWarn } from './debug';
import type { AssetRef } from './ids';

// SessionStorage key for search context
const STORAGE_KEY = 'starches_search_context';
const LAST_VIEWED_KEY = 'lastViewedAsset';

export interface SearchParamsKV {
  searchTerm?: string;
  geoBounds?: string;
  searchFilters?: string;
  selectionPolygon?: string;
}

// Default empty context
const emptyContext: SearchContext = {
  resultIds: [],
  searchParams: {},
  timestamp: 0
};

function parseJson(name: string, text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    debugWarn(`Ignoring malformed JSON in URL parameter ${name}`);
    return undefined;
  }
}

function updateParamsFromURL(searchParams?: SearchParams, compareEmpty: boolean=false): [SearchParams, boolean] {
  let changed = false;

  // This prevents later URL updates overwriting the original search params
  const urlParams = new URLSearchParams(window.location.search);
  const urlFilters = urlParams instanceof URLSearchParams ? urlParams.get('searchFilters') : undefined;
  const urlBounds = urlParams instanceof URLSearchParams ? urlParams.get('geoBounds') : undefined;
  const urlTerm = urlParams instanceof URLSearchParams ? urlParams.get('searchTerm') : undefined;
  const urlPolygon = urlParams instanceof URLSearchParams ? urlParams.get('selectionPolygon') : undefined;

  // If there are no URL parameters set, then there is no comparison needed.
  if (!(urlFilters || urlTerm || urlBounds || urlPolygon) && !compareEmpty) {
    return [searchParams || {}, false];
  }

  searchParams = searchParams || {};

  if (urlTerm && urlTerm != 'null' && /^[_0-9a-z ."'-:{}@]*$/i.exec(urlTerm)) {
    changed ||= (searchParams.searchTerm !== urlTerm);
    searchParams.searchTerm = urlTerm;
  } else {
    changed ||= !!searchParams.searchTerm;
    searchParams.searchTerm = undefined;
  }
  
  const parsedUrlFilters = urlFilters && urlFilters !== '{}' && /^[_0-9a-z ."'-:{}@\[\]]*$/i.exec(urlFilters)
    ? parseJson('searchFilters', urlFilters) : undefined;
  if (parsedUrlFilters !== undefined) {
    changed ||= (searchParams.searchFilters !== parsedUrlFilters);
    searchParams.searchFilters = parsedUrlFilters;
  } else {
    changed ||= !!searchParams.searchFilters;
    searchParams.searchFilters = undefined;
  }
  
  const parsedGeoBounds = urlBounds && /^[-,\[\]_0-9a-f.{}@]*$/i.exec(urlBounds)
    ? parseJson('geoBounds', urlBounds) : undefined;
  if (parsedGeoBounds !== undefined) {
    changed ||= (searchParams.geoBounds !== parsedGeoBounds);
    searchParams.geoBounds = parsedGeoBounds;
  } else {
    changed ||= !!searchParams.geoBounds;
    searchParams.geoBounds = undefined;
  }

  const parsedPolygon = urlPolygon && /^[-,\[\]_0-9a-z."':{}@]*$/i.exec(urlPolygon)
    ? parseJson('selectionPolygon', urlPolygon) : undefined;
  if (parsedPolygon !== undefined) {
    changed ||= (JSON.stringify(searchParams.selectionPolygon) !== urlPolygon);
    searchParams.selectionPolygon = parsedPolygon;
  } else {
    changed ||= !!searchParams.selectionPolygon;
    searchParams.selectionPolygon = undefined;
  }

  return [searchParams, changed];
}

class UrlOnlySearchContextManager implements ISearchContextManager {
  /**
   * Update search context from URL parameters
   */
  async loadContext(): Promise<SearchContext> {
    let [searchParams, changed] = updateParamsFromURL({});
    const context = { ...emptyContext };
    context.searchParams = searchParams;
    return context;
  }

  saveContext(context: SearchContext): void {
    // Nothing to do, as we do not keep context
  }

  saveSearchResults(ids: AssetRef[], params: SearchParams): void {
    // Nothing to do, as we do not keep context
  }
}
class SessionStorageSearchContextManager implements ISearchContextManager {
  /**
   * Check if URL has search context params (indicates return from asset page)
   */
  private hasUrlSearchParams(): boolean {
    const urlParams = new URLSearchParams(window.location.search);
    return !!(urlParams.get('searchTerm') || urlParams.get('searchFilters') || urlParams.get('geoBounds') || urlParams.get('selectionPolygon') || urlParams.get('focusResult'));
  }

  /**
   * Load search context from sessionStorage
   */
  async loadContext(): Promise<SearchContext> {
    let context;

    // Only restore from sessionStorage if URL has search params (returning from asset page)
    // Fresh navigation without params should start with empty context
    const hasParams = this.hasUrlSearchParams();
    debug('URL has search params:', hasParams);

    if (hasParams) {
      try {
        const storedContext = sessionStorage.getItem(STORAGE_KEY);
        if (storedContext) {
          context = JSON.parse(storedContext);
          // Contexts saved by the previous release hold plain slug strings
          context.resultIds = (context.resultIds ?? []).map(
            (entry: string | AssetRef) => typeof entry === 'string' ? { id: null, slug: entry } : entry
          );
          debug('Loaded search context from storage:', context);
        } else {
          debug('No search context found in storage, using empty context');
        }
      } catch (error) {
        debug('Error loading search context from sessionStorage:', error);
      }
    } else {
      debug('Fresh navigation, starting with empty context');
    }

    let [searchParams, changed] = updateParamsFromURL(context && context.searchParams);
    if (changed || !context) {
      context = { ...emptyContext };
      context.searchParams = searchParams;
    }
    return context || { ...emptyContext };
  }

  /**
   * Save context to sessionStorage
   */
  saveContext(context: SearchContext): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(context));
    } catch (error) {
      debugError('Error saving search context to sessionStorage:', error);
    }
  }

  /**
   * Save search results to context
   * @param ids Result refs in order
   * @param params Search parameters used to obtain results
   */
  saveSearchResults(ids: AssetRef[], params: SearchParams): void {
    debug('Saving search results to context:', { 
      count: ids.length, 
      ids, 
      params 
    });

    const context: SearchContext = {
      resultIds: ids,
      searchParams: { ...params },
      timestamp: Date.now()
    };

    this.saveContext(context);

    // Verify storage immediately
    try {
      const storedContext = sessionStorage.getItem(STORAGE_KEY);
      if (storedContext) {
        const parsed = JSON.parse(storedContext);
        debug('Verified stored context:', { 
          count: parsed.resultIds.length,
          storedTimestamp: parsed.timestamp
        });
      }
    } catch (error) {
      debugError('Error verifying stored context:', error);
    }
  }

}

/**
 * Save search results to contexty
 * @param ids Array of asset IDs from search results
 * @param params Search parameters used to obtain results
 */
export async function updateSearchParams(searchParams: SearchParams): Promise<void> {
  let [mergedSearchParams, changed] = updateParamsFromURL(Object.assign({}, searchParams), true);

  if (changed) {
    const flattenedSearchParams: SearchParamsKV = {
      searchTerm: mergedSearchParams.searchTerm,
      searchFilters: mergedSearchParams.searchFilters ? JSON.stringify(mergedSearchParams.searchFilters) : undefined,
      geoBounds: mergedSearchParams.geoBounds ? JSON.stringify(mergedSearchParams.geoBounds) : undefined,
      selectionPolygon: mergedSearchParams.selectionPolygon ? JSON.stringify(mergedSearchParams.selectionPolygon) : undefined,
    };
    const url = await makeSearchQuery(null, mergedSearchParams);
    history.pushState(flattenedSearchParams, "", url);
    // Update the cached URL params so subsequent reads see the new values
    updateBreadcrumbs(mergedSearchParams);
  }
}

/**
 * Save search results to context
 * @param ids Array of asset IDs from search results
 * @param params Search parameters used to obtain results
 */
export async function saveSearchResults(ids: AssetRef[], params: SearchParams): void {
  (await getSearchContextManager()).saveSearchResults(ids, params);
}

/**
 * Get the previous and next results for an asset in the search results
 * @param current Current asset; matched by id when both sides have one, else by slug
 * @returns Object containing previous and next refs, position info, or nulls if not available
 */
export async function getNavigation(current: AssetRef): Promise<{
  prev: AssetRef | null;
  next: AssetRef | null;
  position?: number;
  total?: number;
}> {
  const { resultIds } = await (await getSearchContextManager()).loadContext();

  let currentIndex = resultIds.findIndex(r => r.id && current.id && r.id === current.id);
  if (currentIndex === -1) {
    currentIndex = resultIds.findIndex(r => r.slug === current.slug);
  }
  if (currentIndex === -1) {
    // Substring match for slugs stored in a different format; never applied to ids
    currentIndex = resultIds.findIndex(r => r.slug.includes(current.slug) || current.slug.includes(r.slug));
  }
  if (currentIndex === -1) {
    return { prev: null, next: null };
  }

  return {
    prev: currentIndex > 0 ? resultIds[currentIndex - 1] : null,
    next: currentIndex < resultIds.length - 1 ? resultIds[currentIndex + 1] : null,
    position: currentIndex + 1,
    total: resultIds.length
  };
}

/**
 * Check if search context is available
 */
export async function hasSearchContext(): Promise<boolean> {
  const context = await (await getSearchContextManager()).loadContext();
  return context.resultIds.length > 0;
}

/**
 * Clear the current search context
 */
export async function clearSearchContext(): Promise<void> {
  (await getSearchContextManager()).saveContext(emptyContext);
}

/**
 * Get URL for repeating a search with preserved search context
 */
export async function getSearchUrlWithContext(assetId: string): Promise<string> {
  return makeSearchQuery(null);
}

/**
 * Get URL for navigating to asset with preserved search context
 */
export async function getAssetUrlWithContext(ref: AssetRef): Promise<string> {
  const url = new URL(await makeSearchQuery("/asset"), window.location.origin);
  url.searchParams.set('slug', ref.slug);
  return url.pathname + url.search;
}

/** Remembers the asset being viewed so the search page can focus its card on return. */
export function writeLastViewed(ref: AssetRef): void {
  try {
    sessionStorage.setItem(LAST_VIEWED_KEY, JSON.stringify(ref));
  } catch (error) {
    debugError('Error saving last viewed asset:', error);
  }
}

/** Reads and clears the last viewed asset; a plain string is a value saved by the previous release. */
export function readLastViewed(): AssetRef | null {
  const stored = sessionStorage.getItem(LAST_VIEWED_KEY);
  sessionStorage.removeItem(LAST_VIEWED_KEY);
  if (!stored) return null;
  try {
    const ref = JSON.parse(stored);
    if (ref && typeof ref.slug === 'string') return ref;
  } catch {
    // not JSON: a legacy plain slug
  }
  return { id: null, slug: stored };
}

/**
 * Update breadcrumb display in the DOM based on provided search parameters
 * 
 * @param searchTerm Optional search term
 * @param filters Optional array of filter tags
 * @param geoBounds Optional geographical bounds
 */
export function updateBreadcrumbs(searchParams: SearchParams): void {
  const searchTermEl = document.getElementById('breadcrumb-search-term');
  const filtersEl = document.getElementById('breadcrumb-filters');
  const geoEl = document.getElementById('breadcrumb-geo');
  
  // Clear existing breadcrumbs
  if (searchTermEl) searchTermEl.innerHTML = '';
  if (filtersEl) filtersEl.innerHTML = '';
  if (geoEl) geoEl.innerHTML = '';
  
  // Set search term if available
  if (searchParams.searchTerm && searchTermEl) {
    searchTermEl.innerHTML = `
      <span class="breadcrumb-item">
        <span class="breadcrumb-label">Search:</span>
        ${searchParams.searchTerm}
      </span>
    `;
  }
  
  // Set filters if available
  if (searchParams.searchFilters && Object.keys(searchParams.searchFilters).length > 0 && filtersEl) {
    let html = `
      <span class="breadcrumb-item">
    `;
    for (const [filter, values] of Object.entries(searchParams.searchFilters)) {
      console.log(filter, values);
      html += `
          <span class="breadcrumb-label">${filter.charAt(0).toUpperCase() + filter.substr(1)}:</span>
          ${values.join(', ')}
        </span>
      `;
    }
    filtersEl.innerHTML = html;
  }
  
  // Set geo bounds if available (simplified display)
  if (searchParams.geoBounds && geoEl) {
    geoEl.innerHTML = `
      <span class="breadcrumb-item">
        <span class="breadcrumb-label">Area:</span>
        Map selection applied
      </span>
    `;
  }
}

/**
 * Get breadcrumb information from search context
 * @returns Object containing search term, filters and geographical bounds
 */
export async function getSearchParams(): Promise<SearchParams> {
  // TODO: stop reloading so much
  const { searchParams } = await (await getSearchContextManager()).loadContext();
  return searchParams;
}

export async function getGeoBounds(): Promise<[number, number, number, number] | undefined> {
  const { geoBounds } = await getSearchParams();
  return geoBounds;
}

export async function getSelectionPolygon(): Promise<GeoJSON.Polygon | null | undefined> {
  const { selectionPolygon } = await getSearchParams();
  return selectionPolygon;
}

export async function hasSelectionPolygon(): Promise<boolean> {
  const polygon = await getSelectionPolygon();
  return polygon != null;
}

export async function getFilters(): Promise<{[k: string]: string[]} | undefined> {
  const { searchFilters } = await getSearchParams();
  return searchFilters;
}

export async function getTerm(): Promise<string | undefined> {
  const { searchTerm } = await getSearchParams();
  return searchTerm;
}

export async function makeSearchQuery(path: string | null, searchParams?: SearchParams) {
  if (!searchParams) {
    searchParams = await getSearchParams();
  }

  const urlObj = new URL(path ?? window.location.pathname, window.location.origin);

  if (searchParams.searchTerm) {
    urlObj.searchParams.set('searchTerm', searchParams.searchTerm);
  }

  if (searchParams.geoBounds) {
    urlObj.searchParams.set('geoBounds', JSON.stringify(searchParams.geoBounds));
  }

  if (searchParams.searchFilters) {
    urlObj.searchParams.set('searchFilters', JSON.stringify(searchParams.searchFilters));
  }

  if (searchParams.selectionPolygon) {
    urlObj.searchParams.set('selectionPolygon', JSON.stringify(searchParams.selectionPolygon));
  }

  return urlObj.pathname + urlObj.search;
}

window.addEventListener('DOMContentLoaded', async (event) => {
  const config = await getConfig();

  let contextManager: ISearchContextManager;
  if (config.allowSearchContext) {
    contextManager = new SessionStorageSearchContextManager();
  } else {
    contextManager = new UrlOnlySearchContextManager();
  }
  resolveSearchContextManagerWith(contextManager);
});
