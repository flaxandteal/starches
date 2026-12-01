import type { ReactiveControllerHost } from 'lit';
import { brand } from '@starches/contracts/runtime';
import { provideInstance } from '@starches/components';
import { debugError, getConfig, getSiteInstance } from '@starches/core/page';
import { parseAssetUrlParams, setupSwapLink, relationsOptions } from './asset-config.js';
import { withFullParam } from './asset-url.js';
import { NavigationController, type SearchContext } from './navigation.js';
import { formatTimeElements } from './page-dom.js';
import { setupAssetTitle, setupDemoWarning, setupLegacyRecord, setupRegistryInfo, showRecordNotFound } from './page-parts.js';
import { AssetManager, registerDiscovered, setNavigation } from './store.js';

// The components below the body (relations, the record map) read the site instance through context.
provideInstance(document.body, getSiteInstance());

window.addEventListener('DOMContentLoaded', async () => {
  const assetManagerInstance = new AssetManager();

  await assetManagerInstance.initialize();

  const config = await getConfig();
  const { slug, publicView } = parseAssetUrlParams(config);
  let asset;
  try {
    asset = await assetManagerInstance.loadAssetFromUrl();
  } catch (error) {
    debugError('No record for slug', slug, error);
    showRecordNotFound();
    return;
  }

  // Only a site with search provides the search context, so a record page without it has no prev/next and keeps the template's back links.
  const instance = getSiteInstance();
  const search = instance.has('searchContext') ? await instance.get<SearchContext>('searchContext') : undefined;
  const pageTag = `${brand.elementPrefix}-asset-page`;
  const page = document.querySelector<HTMLElement & ReactiveControllerHost>(pageTag);
  // The components load after site.ts, so the asset page may not be upgraded yet.
  if (page) await customElements.whenDefined(pageTag);
  const navigation = search && new NavigationController(page ?? undefined, search, setNavigation);

  // Run UI setup tasks concurrently where possible
  await Promise.all([
    assetManagerInstance.render(publicView),
    setupRegistryInfo(asset),
    navigation?.setupBackLinks()
  ]);

  // TODO: Make hardcoded check for Sketchfab to display 3D asset more flexible
  if (await asset.asset.__has('external_cross_references')) {
    for (const ecr of await asset.asset.external_cross_references || []) {
      if (await ecr.external_cross_reference_source == "Sketchfab") {
        document.getElementById('sketchfab-viewer')?.classList.remove('hidden');
      }
    }
  }

  // Toggle public/private view based on full param
  const privateViewEl = document.getElementById('private-view');
  const publicViewEl = document.getElementById('public-view');
  if (publicView) {
    publicViewEl?.removeAttribute('hidden');
    privateViewEl?.setAttribute('hidden', '');
  } else {
    privateViewEl?.removeAttribute('hidden');
    publicViewEl?.setAttribute('hidden', '');
  }

  setupAssetTitle(asset.meta.title, asset.asset.__.wkrm.modelName, asset.meta.resourceinstanceid, asset.asset.__.wkrm.graphId, publicView);
  setupSwapLink(slug, publicView, config);

  await setupLegacyRecord(asset, publicView);
  setupDemoWarning(asset);

  formatTimeElements();

  // Load resource relations via Ros Madair (progressive enhancement)
  instance.provide('modelName', assetManagerInstance.modelNameResolver());
  if (relationsOptions(config)) instance.provide('relationsMetaSink', registerDiscovered);

  const currentRef = { id: asset.meta.resourceinstanceid ?? null, slug };
  if (navigation) {
    // Navigation setup with slight delay for localStorage availability
    setTimeout(() => navigation.setupAssetNavigation(currentRef), 100);

    // Store current asset for browser back button focus behavior
    search.writeLastViewed(currentRef);
  }

  history.replaceState({}, "", withFullParam(window.location.href, !publicView));
}, { once: true });
