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
  SearchContext
} from './managers';
import { debug, debugError, debugWarn } from './debug';
import type { AssetRef } from './ids';
import { brand } from './generated/brand';
import { buildSearchUrl, createSearchContext, neighbours, parseSearchParams } from '@starches/core';

const LAST_VIEWED_KEY = 'lastViewedAsset';

export interface SearchParamsKV {
  searchTerm?: string;
  geoBounds?: string;
  searchFilters?: string;
  selectionPolygon?: string;
}

const emptyContext: SearchContext = {
  resultIds: [],
  searchParams: {},
  timestamp: 0
};

function updateParamsFromURL(searchParams?: SearchParams, compareEmpty: boolean=false): [SearchParams, boolean] {
  return parseSearchParams(window.location.search, searchParams, compareEmpty, debugWarn);
}

let localContext: ReturnType<typeof createSearchContext> | undefined;

/** Drops the cached context so tests can change the URL and storage between calls. */
export function resetSearchContextForTests(): void {
  localContext?.reset();
}

function sameApartFromBounds(a: SearchParams, b: SearchParams): boolean {
  const key = (p: SearchParams) => JSON.stringify([
    p.searchTerm || null,
    p.searchFilters && Object.keys(p.searchFilters).length > 0 ? p.searchFilters : null,
    p.selectionPolygon || null
  ]);
  return key(a) === key(b);
}

/**
 * Pushes or replaces the history entry when the params differ from the URL
 * @param ids Array of asset IDs from search results
 * @param params Search parameters used to obtain results
 */
export async function updateSearchParams(searchParams: SearchParams): Promise<void> {
  const [urlParams, changed] = updateParamsFromURL({ ...searchParams }, true);

  if (changed) {
    const flattenedSearchParams: SearchParamsKV = {
      searchTerm: searchParams.searchTerm,
      searchFilters: searchParams.searchFilters ? JSON.stringify(searchParams.searchFilters) : undefined,
      geoBounds: searchParams.geoBounds ? JSON.stringify(searchParams.geoBounds) : undefined,
      selectionPolygon: searchParams.selectionPolygon ? JSON.stringify(searchParams.selectionPolygon) : undefined,
    };
    const url = await makeSearchQuery(null, searchParams);
    // A map move only rewrites the URL; a new term, filter or polygon is a new history entry.
    if (sameApartFromBounds(searchParams, urlParams)) {
      history.replaceState(flattenedSearchParams, "", url);
    } else {
      history.pushState(flattenedSearchParams, "", url);
    }
    updateBreadcrumbs(searchParams);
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

  return neighbours(resultIds, current);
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

  return buildSearchUrl(path ?? window.location.pathname, searchParams);
}

window.addEventListener('DOMContentLoaded', async (event) => {
  const config = await getConfig();

  localContext = createSearchContext({
    storage: sessionStorage,
    storageKey: `${brand.slug}_search_context`,
    currentSearch: () => window.location.search,
    persist: !!config.allowSearchContext,
    onError: debugError
  });
  resolveSearchContextManagerWith(localContext);
});
