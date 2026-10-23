/**
 * Search URL parameters, breadcrumbs and the navigation context that
 * enables previous/next navigation on detail pages.
 */
import {
  getConfig,
  resolveNavigationContextWith,
  SearchParams
} from './managers';
import { debug, debugError, debugWarn } from './debug';
import type { AssetRef } from '@starches/contracts/runtime';
import { brand } from './generated/brand';
import { createNavigationContext } from '@starches/core';
import { buildSearchUrl, parseSearchParams } from '@starches/pagefind';

const LAST_VIEWED_KEY = 'lastViewedAsset';

export interface SearchParamsKV {
  searchTerm?: string;
  geoBounds?: string;
  searchFilters?: string;
  selectionPolygon?: string;
}

function updateParamsFromURL(searchParams?: SearchParams, compareEmpty: boolean=false): [SearchParams, boolean] {
  return parseSearchParams(window.location.search, searchParams, compareEmpty, debugWarn);
}

let cachedParams: { search: string; params: SearchParams } | undefined;

/** Drops the parsed URL params so tests can change the URL between calls. */
export function resetSearchContextForTests(): void {
  cachedParams = undefined;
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
 * Get URL for navigating to asset with preserved search context
 */
export async function getAssetUrlWithContext(ref: Pick<AssetRef, 'slug'>): Promise<string> {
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

/** The search params in the URL, parsed once per distinct query string. */
export async function getSearchParams(): Promise<SearchParams> {
  const search = window.location.search;
  if (cachedParams?.search !== search) {
    cachedParams = { search, params: parseSearchParams(search, undefined, false, debugWarn)[0] };
  }
  return cachedParams.params;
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

  resolveNavigationContextWith(createNavigationContext({
    storage: config.allowSearchContext ? sessionStorage : undefined,
    storageKey: `${brand.slug}_search_context`,
    onError: debugError
  }));
});
