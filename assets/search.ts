import { slugify } from '@starches/core';
import { createSearch } from '@starches/pagefind';
import type { Search } from '@starches/pagefind';
import type { PolygonFilter } from '@starches/contracts/runtime';
import { getConfig } from './managers';
import { getFilters, getTerm, makeSearchQuery, updateSearchParams, getSelectionPolygon } from './searchContext';
import { debug, debugWarn, debugError } from './debug';
import { buildPagefind } from './pagefind';
import { loadManifest } from './manifest';
import { resolveSearchManagerWith, getMap, getMapManager, getFlatbushManager, getNavigationContext, getSiteInstance } from './managers';
import { buildMarkers } from '@starches/map/markers.js';

/** Shows the "search to begin" text while there are no results, and hides it once there are. */
export function toggleInstructions(hasResults: boolean) {
  for (const id of ['map-instructions', 'instructions']) {
    document.getElementById(id)?.classList.toggle('instructions-hidden', hasResults);
  }
}

let resolveSearchManager;
const searchManager: Promise<SearchManager> = new Promise((resolve) => { resolveSearchManager = resolve });

async function handleResults(fg: FeatureCollection, results): Promise<FeatureCollection> {
  const config = await getConfig();
  // fg.clearLayers();
  let resultCount = document.getElementById("result-count");
  const map = await getMap();
  if (results.geofilteredResultCount) {
      const layer = map.getLayer('assets-flat');
      if (results.geofilteredResultCount == results.unfilteredResultCount) {
        if (layer) {
            map.setLayoutProperty('assets-flat', 'visibility', 'visible');
        }
        resultCount.innerHTML = `Showing all <strong>${results.unfilteredResultCount}</strong> search results`;
      } else if (results.unfilteredResultCount === 0 && results.geofilteredResultCount < config.maxMapPoints) {
        if (layer) {
            map.setLayoutProperty('assets-flat', 'visibility', 'visible');
        }
        resultCount.innerHTML = `Showing all <strong>${results.geofilteredResultCount}</strong> search results`;
      } else if (results.geofilteredResultCount > results.unfilteredResultCount) { // when there is no term
        if (layer) {
            map.setLayoutProperty('assets-flat', 'visibility', 'none');
        }
        resultCount.innerHTML = `Showing first <strong>${results.geofilteredResultCount}</strong> search results`;
      } else {
        if (layer) {
            map.setLayoutProperty('assets-flat', 'visibility', 'visible');
        }
        resultCount.innerHTML = `Showing first <strong>${results.geofilteredResultCount}</strong> / <strong>${results.unfilteredResultCount}</strong> search results`;
      }

  } else {
      resultCount.innerHTML = "";
  }
  return buildMarkers(fg, results.results || [], await getFlatbushManager(), config.maxMapPoints, makeSearchQuery, debugError);
}

class SearchManager {
  pagefind;
  lastTerm;
  lastFilters;
  resultHashes: string[] = [];
  core: Search;
  fb;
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
          instance = await buildPagefind((pagefind, term, settings) => this.searchAction(pagefind, term, settings), term);
      } catch (e) {
          console.error(`Could not load pagefind: ${e}`);
          instance = null;
      }

      const searchFilters = await getFilters();
      if (searchFilters && searchFilters.tags && searchFilters.tags.length) {
          searchFilters.tags.forEach(aria => {
            const elt = document.querySelector(`[aria-label="${aria}"]`);
            elt.parentElement.click();
          });
      }

      if (instance) {
          instance.on("results", async (results) => {
              const seq = ++this._searchSeq;
              await getMap();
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
                  this.resultHashes = results.results.map(r => r.id);

                  this.fb = await getFlatbushManager();
                  const geoBounds = this.fb && this.fb.bounds;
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
          const link = (event.target as Element).closest('a[href]:not([data-location])');
          const card = link?.closest<HTMLElement>('[data-slug]');
          const position = card ? Array.from(card.parentElement!.children).indexOf(card) : -1;
          if (!card || card.parentElement?.id !== 'results' || position >= this.resultHashes.length) return;
          navigation.save({
              source: 'pagefind',
              buildId,
              refs: this.resultHashes,
              position,
              slug: card.dataset.slug!,
              backUrl: location.href
          });
      });

      this.fb = await getFlatbushManager();
      const geoBounds = this.fb && this.fb.bounds;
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

      // Initial breadcrumbs setup
      let initialFilterTags = [];
      if (searchFilters && searchFilters.tags) {
          initialFilterTags = searchFilters.tags;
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

      var target = document.querySelector('div#results')
      var observer = new MutationObserver(() => {
          toggleInstructions(target.childNodes.length > 0);
      });
      var config = { characterData: true, attributes: false, childList: true, subtree: true };
      observer.observe(target, config);
      return instance;
  }

  async getPagefindInstance() {
    if (!this.pagefind) {
      this.pagefind = await this.makePagefindInstance();
    }
    return this.pagefind;
  }

  async searchAction(pagefind, term: string, settings: SearchFilters) {
    const mapManager = await getMapManager();
    if (settings && settings.filters) {
        const selectionPolygon = await getSelectionPolygon();
        updateSearchParams({
            searchTerm: term,
            searchFilters: settings.filters,
            geoBounds: this.fb && this.fb.bounds,
            selectionPolygon
        });
        if (settings.filters.tags) {
            const registers = settings.filters.tags.map(t => slugify(t));
            const layerManager = await mapManager.getLayerManager();
            await layerManager.blankExcept(registers);
            registers.map(t => layerManager.ensureRegister(t));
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
        this.lastFilters = settings?.filters && JSON.parse(JSON.stringify(settings.filters));
    }
    return results;
  }

  // The adapter reads this.fb on each call because it is not set until the first results arrive.
  makeCore(pagefind, config): Search {
    return createSearch({
        text: pagefind,
        viewport: {
            ids: () => this.fb?.__filtered__ ?? null,
            records: async (onHeader) => {
                const records = this.fb && await this.fb.getFiltered(true);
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

// SearchManager getter is now in managers.ts

window.addEventListener('DOMContentLoaded', async (event) => {
  const config = await getConfig();
  if (config.hasSearch) {
    const searchManagerInstance = new SearchManager();
    await searchManagerInstance.initialize();
    resolveSearchManagerWith(searchManagerInstance);
  } else {
    resolveSearchManagerWith(undefined);
  }
});
