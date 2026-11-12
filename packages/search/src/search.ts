import { slugify } from '@starches/core';
import { createSearch } from '@starches/pagefind';
import type { Search, SearchOutcome, SearchResult, SearchSettings, SearchFilters } from '@starches/pagefind';
import type { FeatureCollection } from 'geojson';
import type { FlatbushManager } from '@starches/map';
import type { PolygonFilter } from '@starches/contracts/runtime';
import { getConfig, debug, debugError, loadManifest, getNavigationContext, getSiteInstance } from '@starches/core/page';
import { getFilters, getTerm, makeSearchQuery, updateSearchParams, getSelectionPolygon, cards } from '@starches/pagefind/page';
import { buildPagefind, slugOfResult } from '@starches/pagefind/search-ui';
import { getMap, getMapManager, getFlatbushManager } from './managers.js';
import { buildMarkers } from '@starches/map/markers';

/** Shows the "search to begin" text while there are no results, and hides it once there are. */
export function toggleInstructions(hasResults: boolean) {
  document.querySelectorAll('#map-instructions,#instructions,#help-content').forEach((el) => el.classList.toggle('instructions-hidden', hasResults));
}

async function handleResults(fg: FeatureCollection, results: SearchOutcome): Promise<FeatureCollection> {
  const config = await getConfig();
  const resultCount = document.getElementById("result-count");
  const map = await getMap();
  if (results.geofilteredResultCount) {
      const layer = map.getLayer('assets-flat');
      const unfiltered = results.unfilteredResultCount;
      const noTerm = unfiltered !== undefined && results.geofilteredResultCount > unfiltered
        && !(unfiltered === 0 && results.geofilteredResultCount < config.maxMapPoints);
      if (layer) map.setLayoutProperty('assets-flat', 'visibility', noTerm ? 'none' : 'visible');
      if (resultCount) resultCount.innerHTML = `Showing all <strong>${results.geofilteredResultCount}</strong> search results`;

  } else if (resultCount) {
      resultCount.innerHTML = "";
  }
  return buildMarkers(fg, results.results || [], await getFlatbushManager(), config.maxMapPoints, cards, makeSearchQuery, debugError);
}

// Lives as long as the page and owns the Pagefind instance; moving to Pagefind's core API makes this a search controller.
class SearchManager {
  pagefind: any;
  lastTerm?: string;
  lastFilters?: SearchFilters;
  resultHashes: string[] = [];
  core?: Search;
  fb?: FlatbushManager;
  _searchSeq = 0;

  async initialize() {
      return this.getPagefindInstance()
  }

  async makePagefindInstance() {
      let instance;
      let term = await getTerm();
      const fg: FeatureCollection = {
          'type': 'FeatureCollection',
          'features': []
      };
      try {
          instance = await buildPagefind((pagefind, term, settings) => this.searchAction(pagefind, term, settings));
      } catch (e) {
          console.error(`Could not load pagefind: ${e}`);
          instance = null;
      }

      const searchFilters = await getFilters();
      if (searchFilters && searchFilters.tags && searchFilters.tags.length) {
          searchFilters.tags.forEach(aria => {
            const elt = document.querySelector(`[aria-label="${aria}"]`);
            elt?.parentElement?.click();
          });
      }

      if (instance) {
          instance.on("results", async (results: SearchOutcome) => {
              const seq = ++this._searchSeq;
              toggleInstructions(results.results.length > 0);
              return handleResults(fg, results).then(async (fg) => {
                  if (seq !== this._searchSeq) return;
                  const m = await getMap();
                  m.getSource('assets').setData(fg);

                  // Notify extrusion overlays of matched slugs (fallback markers) and hashes (located results)
                  const matchedSlugs = fg.features.map(f => f.properties?.slug).filter(Boolean);
                  const matchedHashes = fg.features.map(f => f.properties?.hash).filter(Boolean);
                  m.fire('searchresults' as any, { slugs: matchedSlugs, hashes: matchedHashes });

                  // The clicked card's position in these hashes is saved for prev/next on the asset page
                  debug("Raw search results:", results.results);
                  this.resultHashes = results.results.map((r: SearchResult) => r.id);

                  this.fb = await getFlatbushManager();
                  const geoBounds = this.fb?.bounds ?? undefined;
                  const selectionPolygon = await getSelectionPolygon();

                  await updateSearchParams({
                    searchTerm: this.lastTerm,
                    searchFilters: this.lastFilters,
                    geoBounds,
                    selectionPolygon
                  });
              })
          });
      }

      const navigation = await getNavigationContext();
      const buildId = (await loadManifest())?.buildId ?? '';
      // Saved in the click itself, so it is stored before a link opens in a new tab and copies session storage.
      document.getElementById('results')?.addEventListener('click', (event) => {
          const path = event.composedPath();
          const link = path.find((node): node is Element => node instanceof Element && node.matches('a[href]:not([data-location])'));
          const item = path.find((node): node is HTMLElement => node instanceof HTMLElement && node.matches('li[data-id]'));
          const position = item ? this.resultHashes.indexOf(item.dataset.id!) : -1;
          const slug = position >= 0 ? slugOfResult(item!.dataset.id!) : undefined;
          if (!link || !slug) return;
          navigation.save({
              source: 'pagefind',
              buildId,
              refs: this.resultHashes,
              position,
              slug,
              backUrl: location.href
          });
      });

      this.fb = await getFlatbushManager();
      const geoBounds = this.fb?.bounds ?? undefined;
      const selectionPolygon = await getSelectionPolygon();

      if (term) {
          const input = document.getElementById("search") as HTMLInputElement;
          if (input) {
              input.value = term;
          }
          if (instance) {
              instance.searchTerm = term;
          }
      }

      updateSearchParams({
          searchTerm: term,
          searchFilters,
          geoBounds,
          selectionPolygon
      });

      if ((term || searchFilters) && instance) {
          instance.retriggerSearch();
      }

      return instance;
  }

  async getPagefindInstance() {
    if (!this.pagefind) {
      this.pagefind = await this.makePagefindInstance();
    }
    return this.pagefind;
  }

  async searchAction(pagefind: any, term: string, settings: SearchSettings): Promise<SearchOutcome> {
    const mapManager = await getMapManager();
    if (settings && settings.filters) {
        const selectionPolygon = await getSelectionPolygon();
        updateSearchParams({
            searchTerm: term,
            searchFilters: settings.filters,
            geoBounds: this.fb?.bounds ?? undefined,
            selectionPolygon
        });
        if (settings.filters.tags) {
            const registers = settings.filters.tags.map(t => slugify(t));
            const layerManager = await mapManager.getLayerManager();
            await layerManager.blankExcept(registers);
            registers.forEach(t => layerManager.ensureRegister(t));
        }
    }

    const map = await getMap();
    const config = await getConfig();
    this.core ??= this.makeCore(pagefind, config);
    const results = await this.core.run(term, settings, {
        zoom: map && map.getZoom(),
        polygon: await getSelectionPolygon(),
    });
    mapManager.setMapCover(results.covered);
    if (!results.covered) {
        this.lastTerm = term;
        this.lastFilters = settings?.filters && structuredClone(settings.filters);
    }
    return results;
  }

  // The adapter reads this.fb on each call because it is not set until the first results arrive.
  makeCore(pagefind: any, config: Awaited<ReturnType<typeof getConfig>>): Search {
    return createSearch({
        text: pagefind,
        viewport: {
            ids: () => this.fb?.__filtered__ ?? null,
            records: async (onHeader) => {
                const records = this.fb ? await this.fb.getFiltered(true) as any[] | null : null;
                if (this.fb?.totalFeatures !== undefined) onHeader?.({ featuresCount: this.fb.totalFeatures });
                return records;
            },
        },
        toResult: (record) => record,
        pointOf: (hash) => this.fb?.pointOf(hash)?.point,
        filterPolygon: async (results, polygon, pointOf) =>
            (await getSiteInstance().get<PolygonFilter>('polygonFilter'))(results, polygon, pointOf),
        config,
        emit: (name, detail) => getSiteInstance().emit(name, detail),
    });
  }
};

window.addEventListener('DOMContentLoaded', async () => {
  const config = await getConfig();
  if (config.hasSearch) {
    const searchManagerInstance = new SearchManager();
    await searchManagerInstance.initialize();
    getSiteInstance().provide('searchManager', searchManagerInstance);
  } else {
    getSiteInstance().provide('searchManager', undefined);
  }
});
