import { slugify } from '@starches/core';
import { createSearch } from '@starches/pagefind';
import type { Search, SearchOutcome, SearchResult, SearchSettings, SearchFilters } from '@starches/pagefind';
import type { FeatureCollection } from 'geojson';
import type { FlatbushManager } from '@starches/map';
import type { PolygonFilter } from '@starches/contracts/runtime';
import { getConfig, debug, debugError, loadManifest, getNavigationContext, getSiteInstance } from '@starches/core/page';
import { getFilters, getTerm, makeSearchQuery, updateSearchParams, getSelectionPolygon, cards } from '@starches/pagefind/page';
import { loadPagefind, mountSearchUi, slugOfResult, type PagefindApi } from '@starches/pagefind/search-ui';
import { resultIds, runSearch, searchStore } from '@starches/pagefind/store';
import { getMap, getMapManager, getFlatbushManager } from './managers.js';
import { buildMarkers } from '@starches/map/markers';

// The modular UI's input waited this long after the last keystroke before searching.
const DEBOUNCE_MS = 300;

/** Shows the "search to begin" text while there are no results, and hides it once there are. */
export function toggleInstructions(hasResults: boolean) {
  document.querySelectorAll('#map-instructions,#instructions,#help-content').forEach((el) => el.classList.toggle('instructions-hidden', hasResults));
}

resultIds.listen((ids) => toggleInstructions(ids.length > 0));

/** Puts the URL's term and filters in the store, so the input and filters show them and the first search uses them. */
export async function restoreFromUrl() {
  const term = await getTerm();
  const searchFilters = await getFilters();
  if (term) searchStore.term.set(term);
  if (searchFilters) searchStore.filters.set(searchFilters);
  return { term, searchFilters };
}

async function handleResults(fg: FeatureCollection, results: SearchOutcome): Promise<FeatureCollection> {
  const config = await getConfig();
  const map = await getMap();
  if (results.geofilteredResultCount) {
      const layer = map.getLayer('assets-flat');
      const unfiltered = results.unfilteredResultCount;
      const noTerm = unfiltered !== undefined && results.geofilteredResultCount > unfiltered
        && !(unfiltered === 0 && results.geofilteredResultCount < config.maxMapPoints);
      if (layer) map.setLayoutProperty('assets-flat', 'visibility', noTerm ? 'none' : 'visible');
  }
  return buildMarkers(fg, results.results || [], await getFlatbushManager(), config.maxMapPoints, cards, makeSearchQuery, debugError);
}

// Lives as long as the page, owns the Pagefind instance, and runs a search whenever the store's term or filters change.
export class SearchManager {
  pagefind: Promise<PagefindApi | null> = Promise.resolve(null);
  lastTerm?: string;
  lastFilters?: SearchFilters;
  resultHashes: string[] = [];
  core?: Search;
  fb?: FlatbushManager;
  _searchSeq = 0;
  fg: FeatureCollection = {
      'type': 'FeatureCollection',
      'features': []
  };
  debounce?: ReturnType<typeof setTimeout>;

  async initialize() {
      const { term, searchFilters } = await restoreFromUrl();
      // Listening before the slow start-up below, so a term typed meanwhile still searches; the URL's values are in already, and searched once at the end.
      searchStore.term.listen(() => {
          clearTimeout(this.debounce);
          this.debounce = setTimeout(() => this.retriggerSearch(), DEBOUNCE_MS);
      });
      searchStore.filters.listen(() => this.retriggerSearch());

      this.pagefind = loadPagefind().catch((e) => {
          console.error(`Could not load pagefind: ${e}`);
          return null;
      });
      await mountSearchUi();
      const pagefind = await this.pagefind;
      if (pagefind) {
          const filterList = await pagefind.filters() || {};
          debug('[pagefind] filters:', JSON.stringify(Object.keys(filterList)), 'total keys:', Object.keys(filterList).length);
          searchStore.available.set(filterList);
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

      updateSearchParams({
          searchTerm: term,
          searchFilters,
          geoBounds,
          selectionPolygon
      });

      // Not awaited: the search waits on the map, which waits for this manager to be provided.
      if (term || searchFilters) {
          void this.retriggerSearch();
      }
  }

  /** Searches with the store's term and filters, then draws the results on the map; the map calls this when its view changes. */
  async retriggerSearch() {
      const pagefind = await this.pagefind;
      if (!pagefind) return;
      const results = await this.searchAction(pagefind, searchStore.term.get(), { filters: searchStore.filters.get() });
      if (results) await this.showResults(results);
  }

  async showResults(results: SearchOutcome) {
      const seq = ++this._searchSeq;
      // Each search edits its own copy, so an older one finishing late cannot add its markers to a newer one's.
      const fg = await handleResults({ ...this.fg, features: [...this.fg.features] }, results);
      if (seq !== this._searchSeq) return;
      this.fg = fg;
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
  }

  async searchAction(pagefind: PagefindApi, term: string, settings: SearchSettings): Promise<SearchOutcome | undefined> {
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
    const results = await runSearch(this.core, {
        zoom: map && map.getZoom(),
        polygon: await getSelectionPolygon(),
    });
    if (!results) return undefined;
    mapManager.setMapCover(results.covered);
    if (!results.covered) {
        this.lastTerm = term;
        this.lastFilters = settings?.filters && structuredClone(settings.filters);
    }
    return results;
  }

  // The adapter reads this.fb on each call because it is not set until the first results arrive.
  makeCore(pagefind: PagefindApi, config: Awaited<ReturnType<typeof getConfig>>): Search {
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
