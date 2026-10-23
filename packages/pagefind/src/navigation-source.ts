import type { NavigationResolver } from '@starches/contracts/runtime';

/** The `navigation:pagefind` resolver: a hash becomes the record's slug and title from its one fragment. */
export function createPagefindResolver(getById: (hash: string) => Promise<any>): NavigationResolver {
  return async (hash) => {
    const { meta } = await getById(hash);
    return { slug: meta.slug, title: meta.title };
  };
}
