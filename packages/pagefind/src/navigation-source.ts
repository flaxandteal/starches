import type { NavigationResolver } from '@starches/contracts/runtime';
import type { CardStore } from './card-store.js';

/** The `navigation:pagefind` resolver: a hash becomes the record's slug and title from its card. */
export function createPagefindResolver(cards: CardStore): NavigationResolver {
  return async (hash) => {
    const { slug, title } = await cards.get(hash);
    return { slug, title };
  };
}
