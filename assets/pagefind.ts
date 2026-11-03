import * as PagefindModularUI from "@pagefind/modular-ui";
import { customFilterPills } from "filterPills";

import { loadCard } from "@starches/pagefind";
import { cards } from "./card-store";
import { makeSearchQuery, readLastViewed, updateSearchParams } from "./searchContext";
import { getConfig, getNavigationContext, getSiteInstance } from './managers';
import { debug } from './debug';
import { brand } from './generated/brand';
import { loadFilterLabels, loadManifest } from "./manifest";
import { wrapFetchWithTextFallback } from "@starches/pagefind/pagefind";
import { renderFilters, addActiveFilter } from "./map-ui";

window.fetch = wrapFetchWithTextFallback(window.fetch);

const slugs = new Map<string, string>();

/** The slug of a result card that has loaded, by Pagefind result id. */
export const slugOfResult = (id: string): string | undefined => slugs.get(id);

/**
 * Get template text (for non-compiled use like filter templates)
 * @param templatePath - The path to fetch the template from
 * @returns Template text as string
 */
async function loadTemplateText(templatePath: string): Promise<string> {
    const response = await fetch(templatePath);
    if (!response.ok) {
        throw new Error(`Failed to load template: ${response.statusText}`)
    }
    return await response.text();
}

export async function buildPagefind(searchAction: (term: string, settings: object, pagefind: any) => Promise<any>) {

    const instance = new PagefindModularUI.Instance({
        showImages: false,
        debounceTimeoutMs: 800,
        bundlePath: "./pagefind/",
        allowEmptySearch: true,
        searchAction,
        ranking: {
            termSimilarity: 2.5
        }
    });

    const input = (await getConfig()).search?.useCustomInput
        ? new PagefindModularUI.Input({ inputElement: "#search" })
        : new PagefindModularUI.Input({ containerElement: "#search" });
    
    // Handle clear button click
    const clearButton = document.getElementById('search-clear');
    const searchInput = document.getElementById('search') as HTMLInputElement;
    if (clearButton && searchInput) {
        clearButton.addEventListener('click', async () => {
            searchInput.value = '';
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));

            // Clear map markers and reset layer visibility
            if (window.map) {
                const emptyFeatures: GeoJSON.FeatureCollection = {
                    type: 'FeatureCollection',
                    features: []
                };
                const source = window.map.getSource('assets');
                if (source && 'setData' in source) {
                    source.setData(emptyFeatures);
                }
                // Reset assets-flat layer visibility to none
                const layer = window.map.getLayer('assets-flat');
                if (layer) {
                    window.map.setLayoutProperty('assets-flat', 'visibility', 'none');
                }
                // Clear the search params as we avoid the call back in clearDraw due to a race condition 
                // where the draw clear triggers a search before the input is cleared, causing an immediate re-population of the map with all results
                await updateSearchParams({
                    searchTerm: undefined,
                    searchFilters: undefined,
                    selectionPolygon: undefined
                });

                // clear polygon selection
                if (window.map.resetViewControl) {
                    window.map.resetViewControl.clearDraw(true);
                }
            }
        });
    }

    // const designationFilters = new PagefindModularUI.FilterPills({
    //     containerElement: "#filter-designation",
    //     filter: "designations",
    //     alwaysShow: true
    // });

    const filterTemplate = await loadTemplateText('/templates/filter-list-template.html');
    
    instance.add(input);
    instance.on("loading", () => {
        let rc = document.getElementById("result-count");
        rc.innerHTML = "";
        let p = document.createElement("p");
        p.classList = 'fade';
        p.innerText = 'Searching...';
        rc.append(p);
    });
    const config = await getConfig();

    const resultsEl = document.getElementById('results')!;
    const list = document.createElement(`${brand.elementPrefix}-result-list`) as HTMLElement & {
        ids: string[];
        load: (id: string) => Promise<Record<string, unknown>>;
        focusId?: string;
        selectedId?: string;
    };
    resultsEl.append(list);

    // The selected record's card stays marked and in view; it is deselected once it leaves the results of a settled map.
    const site = getSiteInstance();
    site.on('select', (id) => { list.selectedId = id ?? undefined; });
    list.addEventListener(`${brand.eventPrefix}deselect`, () => {
        if (!window.map?.isMoving()) site.emit('select', null);
    });

    let current = new Map<string, any>();
    list.load = async (id) => {
        const card = await loadCard(id, cards, makeSearchQuery);
        slugs.set(id, String(card.slug ?? ''));
        return card;
    };

    // Return from an asset page: focus the card that was clicked, found by its place in the saved results.
    const focusSlug = readLastViewed()?.slug;
    const saved = focusSlug ? (await getNavigationContext()).load() : null;
    const focusId = saved && saved.slug === focusSlug ? saved.refs[saved.position] : undefined;

    instance.on("results", (found: { results: Array<{ id: string }> }) => {
        current = new Map(found.results.map(r => [r.id, r]));
        list.ids = found.results.map(r => r.id);
        if (focusId && current.has(focusId)) list.focusId = focusId;
    });
    await instance.__load__();

    // Get all available filters directly from the index
    const filterList = await instance.__pagefind__.filters() || {};
    console.debug('[pagefind] filters:', JSON.stringify(Object.keys(filterList)), 'total keys:', Object.keys(filterList).length);

    // Load filter value labels (e.g. registry slug → human-readable name)
    const filterLabels = await loadFilterLabels(await loadManifest());

    if (Object.keys(filterList).length > 0) {
        renderFilters(Object.keys(filterList));
        console.debug('[pagefind] renderFilters done, checking mount points');

        for (let [key, items] of Object.entries(filterList)) {
            const mountPoint = document.getElementById(`filter-${key}`);
            console.debug(`[pagefind] filter "${key}": ${Object.keys(items as object).length} values, mount=#filter-${key} exists=${!!mountPoint}`);
            try {
                const filters = new customFilterPills({
                    containerElement: `#filter-${key}`,
                    filter: key,
                    alwaysShow: true,
                    customTemplate: filterTemplate as string,
                    onFilterSelect: addActiveFilter,
                    valueLabels: filterLabels[key] || {},
                });

                const filterEntries = Object.entries(items as Record<string, number>);
                filters.available = [["All", 0], ...filterEntries];

                instance.add(filters);
                filters.update();
                console.debug(`[pagefind] filter "${key}" pills rendered`);
                console.log('[pagefind] mount element:', mountPoint);
                console.log('[pagefind] mount innerHTML:', mountPoint?.innerHTML);
                console.log('[pagefind] filterContent element:', document.getElementById('filterContent'));
                console.log('[pagefind] tag-content element:', document.getElementById('tag-content'));
            } catch (e) {
                console.error(`[pagefind] filter "${key}" error:`, e);
            }
        }
    }
    

    // Cards render in shadow roots, so the click's path is the way to find a site's view-on-map link.
    const resultsContainer = document.querySelector('#results');
    if (resultsContainer) {
        resultsContainer.addEventListener('click', (event) => {
            const viewButton = event.composedPath().find(
                (node): node is Element => node instanceof Element && node.matches('a.view-button'));
            if (viewButton) {
                event.preventDefault();
                let locationStr = viewButton.getAttribute('data-location');
                const item = event.composedPath().find(
                    (node): node is HTMLElement => node instanceof HTMLElement && node.matches('li[data-id]'));
                const id = item?.dataset.id;
                debug('[view-on-map] clicked, locationStr:', locationStr, 'id:', id, 'map:', !!window.map);
                if (locationStr && window.map) {
                    if (!locationStr.includes("[")) {
                        locationStr = `[${locationStr}]`;
                    }
                    const location = JSON.parse(locationStr);
                    // Highlight immediately so the pin glows while the camera animates,
                    // then defer the popup to moveend so it lands when the map has settled.
                    // @ts-expect-error selectFeatureAtCoordinates attached in map.ts
                    const marker = window.selectFeatureAtCoordinates?.(location[0], location[1]);
                    // Selecting eases the map; the fly interrupts that ease, and its moveend comes before this listener.
                    if (id) site.emit('select', id);
                    window.map.flyTo({ center: location, zoom: (config.minSearchZoom || 10) + 1 });
                    const showPopup = async () => {
                        const nearest = await marker;
                        // The nearest marker can be another record, or missing while markers rebuild; the card's hash is enough for the popup.
                        const feature = nearest?.properties?.hash === id
                            ? nearest
                            : { type: 'Feature', geometry: { type: 'Point', coordinates: location }, properties: { hash: id } };
                        debug('[view-on-map] feature:', feature);
                        // @ts-expect-error showFeaturePopup attached in map.ts
                        await window.showFeaturePopup?.(feature);
                    };
                    // Under prefers-reduced-motion MapLibre jumps, and the jump's moveend has already fired.
                    if (window.map.isMoving()) window.map.once('moveend', showPopup);
                    else void showPopup();
                }
            }
        });
    }

    return instance;
}

