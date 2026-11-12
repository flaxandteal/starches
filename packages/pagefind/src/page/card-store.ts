import { createCardStore, type CardStore } from '../card-store.js';
import { getSiteInstance, loadManifest } from '@starches/core/page';

// The first bundle to load provides the store, so every bundle on the page reads the same cached files.
getSiteInstance().provide('cards', createCardStore({ manifest: loadManifest(), fetch: (url) => fetch(url) }));

/** The page's card store: cards by Pagefind hash. */
export const cards: CardStore = {
  get: async (hash) => (await getSiteInstance().get<CardStore>('cards')).get(hash),
};
