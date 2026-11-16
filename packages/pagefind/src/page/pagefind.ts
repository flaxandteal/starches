import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";

import { loadCard } from "../card-data.js";
import type { SearchFilters, SearchResult } from "../search.js";
import { searchStore, type FilterCounts } from "../search-store.js";
import { cards } from "./card-store.js";
import { makeSearchQuery, readLastViewed, updateSearchParams } from "./search-context.js";
import { getConfig, getNavigationContext, getSiteInstance, debug } from '@starches/core/page';
import { brand } from '@starches/contracts/runtime';
import "./filter-ui.js";

// The map element sets page.map once it loads; typed here so search does not depend on the map package.
const page = window as unknown as { map?: MLMap & { resetViewControl?: { clearDraw(silent: boolean): void } } };

// Resolved against this bundle's URL, as the modular UI resolved it.
const BUNDLE_PATH = "./pagefind/";

const slugs = new Map<string, string>();

/** The slug of a result card that has loaded, by Pagefind result id. */
export const slugOfResult = (id: string): string | undefined => slugs.get(id);

/** The parts of Pagefind's search API that search uses. */
export interface PagefindApi {
    options(options: Record<string, unknown>): Promise<void>;
    search(term: string, options?: { filters?: SearchFilters }): Promise<{ results: SearchResult[]; unfilteredResultCount: number; filters?: FilterCounts; totalFilters?: FilterCounts }>;
    filters(): Promise<FilterCounts>;
}

/** Imports the site's Pagefind bundle, ranked as the modular UI ranked it. */
export async function loadPagefind(): Promise<PagefindApi> {
    const pagefind: PagefindApi = await import(/* @vite-ignore */ `${BUNDLE_PATH}pagefind.js`);
    // Pagefind 1.5 searches in a worker by default, and the worker's fetches would miss the `.txt` fallback that wraps this thread's fetch.
    await pagefind.options({ ranking: { termSimilarity: 2.5 }, noWorker: true });
    return pagefind;
}

/** Joins the page's search markup to the search store: a site's own input, the clear button, the result list and its view-on-map links. */
export async function mountSearchUi() {
    const config = await getConfig();
    // A theme's own `<input id="search">`, which the modular UI also bound whatever `useCustomInput` said.
    const searchInput = document.getElementById('search');
    if (searchInput instanceof HTMLInputElement) {
        searchInput.addEventListener('input', () => searchStore.term.set(searchInput.value));
        searchStore.term.subscribe((term) => {
            if (searchInput.value !== term) searchInput.value = term;
        });
    }

    // Handle clear button click
    const clearButton = document.getElementById('search-clear');
    if (clearButton) {
        clearButton.addEventListener('click', async () => {
            searchStore.term.set('');

            // Clear map markers and reset layer visibility
            if (page.map) {
                const emptyFeatures: GeoJSON.FeatureCollection = {
                    type: 'FeatureCollection',
                    features: []
                };
                const source = page.map.getSource<GeoJSONSource>('assets');
                if (source && 'setData' in source) {
                    source.setData(emptyFeatures);
                }
                // Reset assets-flat layer visibility to none
                const layer = page.map.getLayer('assets-flat');
                if (layer) {
                    page.map.setLayoutProperty('assets-flat', 'visibility', 'none');
                }
                // Clear the search params as we avoid the call back in clearDraw due to a race condition
                // where the draw clear triggers a search before the input is cleared, causing an immediate re-population of the map with all results
                await updateSearchParams({
                    searchTerm: undefined,
                    searchFilters: undefined,
                    selectionPolygon: undefined
                });

                // clear polygon selection
                if (page.map.resetViewControl) {
                    page.map.resetViewControl.clearDraw(true);
                }
            }
        });
    }

    // The filter toggle stays hidden until the index has filters to show.
    const filterToggle = document.getElementById('filter-toggle');
    if (filterToggle) {
        searchStore.available.subscribe((available) => {
            filterToggle.hidden = Object.keys(available).length === 0;
        });
    }

    const resultsEl = document.getElementById('results');
    if (!resultsEl) return;
    const list = document.createElement(`${brand.elementPrefix}-result-list`) as HTMLElement & {
        search: boolean;
        load: (id: string) => Promise<Record<string, unknown>>;
    };
    list.search = true;
    list.load = async (id) => {
        const card = await loadCard(id, cards, makeSearchQuery);
        slugs.set(id, String(card.slug ?? ''));
        return card;
    };
    resultsEl.append(list);

    // The selected record's card stays marked and in view; it is deselected once it leaves the results of a settled map.
    const site = getSiteInstance();
    site.on('select', (id) => { searchStore.selectedId.set(id ?? undefined); });
    list.addEventListener(`${brand.eventPrefix}deselect`, () => {
        if (!page.map?.isMoving()) site.emit('select', null);
    });

    // Return from an asset page: focus the card that was clicked, found by its place in the saved results.
    const focusSlug = readLastViewed()?.slug;
    const saved = focusSlug ? (await getNavigationContext()).load() : null;
    if (saved && saved.slug === focusSlug) searchStore.focusId.set(saved.refs[saved.position]);

    // Cards render in shadow roots, so the click's path is the way to find a site's view-on-map link.
    resultsEl.addEventListener('click', (event) => {
        const viewButton = event.composedPath().find(
            (node): node is Element => node instanceof Element && node.matches('a.view-button'));
        if (viewButton) {
            event.preventDefault();
            let locationStr = viewButton.getAttribute('data-location');
            const item = event.composedPath().find(
                (node): node is HTMLElement => node instanceof HTMLElement && node.matches('li[data-id]'));
            const id = item?.dataset.id;
            debug('[view-on-map] clicked, locationStr:', locationStr, 'id:', id, 'map:', !!page.map);
            if (locationStr && page.map) {
                if (!locationStr.includes("[")) {
                    locationStr = `[${locationStr}]`;
                }
                const location = JSON.parse(locationStr);
                // Highlight immediately so the pin glows while the camera animates,
                // then defer the popup to moveend so it lands when the map has settled.
                // @ts-expect-error selectFeatureAtCoordinates attached in packages/map/src/element/map-controller.ts
                const marker = window.selectFeatureAtCoordinates?.(location[0], location[1]);
                // Selecting eases the map; the fly interrupts that ease, and its moveend comes before this listener.
                if (id) site.emit('select', id);
                page.map.flyTo({ center: location, zoom: (config.minSearchZoom || 10) + 1 });
                const showPopup = async () => {
                    const nearest = await marker;
                    // The nearest marker can be another record, or missing while markers rebuild; the card's hash is enough for the popup.
                    const feature = nearest?.properties?.hash === id
                        ? nearest
                        : { type: 'Feature', geometry: { type: 'Point', coordinates: location }, properties: { hash: id } };
                    debug('[view-on-map] feature:', feature);
                    // @ts-expect-error showFeaturePopup attached in packages/map/src/element/map-controller.ts
                    await window.showFeaturePopup?.(feature);
                };
                // Under prefers-reduced-motion MapLibre jumps, and the jump's moveend has already fired.
                if (page.map.isMoving()) page.map.once('moveend', showPopup);
                else void showPopup();
            }
        }
    });
}
