import { createCardStore } from '@starches/pagefind';
import type { CardStore } from '@starches/pagefind';
import { getSiteInstance } from './managers';
import { loadManifest } from './manifest';

// The first bundle to load provides the store, so every bundle on the page reads the same cached files.
getSiteInstance().provide('cards', createCardStore({ manifest: loadManifest(), fetch: (url) => fetch(url) }));

/** The page's card store: cards by Pagefind hash. */
export const cards: CardStore = {
  get: async (hash) => (await getSiteInstance().get<CardStore>('cards')).get(hash),
};
