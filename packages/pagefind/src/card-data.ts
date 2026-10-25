import { callSwappable } from '@starches/core';
import type { Card, CardStore } from './card-store.js';

/** Turns a site path into a link that carries the search context. */
export type SearchQuery = (path: string) => Promise<string>;

/** What a result card binds, from a record's card. */
export async function defaultCardData(card: Card, searchQuery: SearchQuery): Promise<Record<string, unknown>> {
  return {
    ...card,
    title: card.title || 'Untitled',
    url: await searchQuery(card.url),
    excerpt: (card.rawContent ?? '').trim(),
    location: card.location ? JSON.parse(card.location) : null,
    slug: card.slug || '',
  };
}

/** The data for one result's card: the site's `cardData` when it provided one, else the default. */
export async function loadCard(hash: string, cards: CardStore, searchQuery: SearchQuery): Promise<Record<string, unknown>> {
  return callSwappable('cardData', defaultCardData, await cards.get(hash), searchQuery);
}
