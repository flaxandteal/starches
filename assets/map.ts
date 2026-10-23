import { makeSearchQuery, getGeoBounds, updateSearchParams, getSearchParams, getSelectionPolygon } from './searchContext';
import { filterByPolygon, mapRegistry } from '@starches/map';
import type { MapPageHost } from '@starches/map/map-controller.js';
import type { SelectionPolygonService } from '@starches/map';
import { drawFeature } from '@starches/map/draw.js';
import { registerArcgisBasemaps } from '@starches/map/basemaps/arcgis.js';
import { provideInstance } from '@starches/components/context.js';
import { getSiteInstance, getSearchManager } from './managers';
import { loadTemplate } from './handlebar-utils';
import { debugWarn, debugError } from './debug';
import { loadManifest, outputUrl } from './manifest';
import { loadFragment } from './pagefind-fragment';

// The map element (components bundle) reads all of this from the site instance when it connects.
const instance = getSiteInstance();
provideInstance(document.body, instance);
// Search reads this when it runs, so a page without the map bundle never loads the polygon filter.
instance.provide('polygonFilter', filterByPolygon);
registerArcgisBasemaps(instance);
mapRegistry(instance).extend('map-feature', drawFeature);

const host: MapPageHost = {
  searchQuery: makeSearchQuery,
  loadFragment,
  outputUrl: async (key, fallback, values) => outputUrl(await loadManifest(), key, fallback, values),
  popupTemplate: loadTemplate('/templates/map-dialog-template.html'),
  debugWarn,
  debugError,
  geoBounds: getGeoBounds,
};
instance.provide('mapHost', host);

instance.provide('selectionPolygon', {
  current: getSelectionPolygon,
  async update(selectionPolygon) {
    await updateSearchParams({ ...(await getSearchParams()), selectionPolygon });
    const sm = await getSearchManager();
    const pagefind = await sm?.getPagefindInstance();
    pagefind?.retriggerSearch();
  }
} satisfies SelectionPolygonService);

document.addEventListener('DOMContentLoaded', () => {
  const resetLink = document.getElementById("reset-link") as HTMLElement;
  if (resetLink) {
    resetLink.addEventListener("click", (event) => {
      // @ts-expect-error No resetView on window
      window.resetView();
      event.preventDefault();
    });
  }
}, { once: true });
