import type { AssetRef, NavigationContext, NavigationEntry, NavigationResolver } from '@starches/contracts/runtime';

export interface Neighbours {
  prev: AssetRef | null;
  next: AssetRef | null;
  position?: number;
  total?: number;
}

/** Finds the previous and next result: by id, then exact slug, then slug substring (never id substring). */
export function neighbours(resultIds: AssetRef[], current: AssetRef): Neighbours {
  let index = resultIds.findIndex(r => r.id && current.id && r.id === current.id);
  if (index === -1) {
    index = resultIds.findIndex(r => r.slug === current.slug);
  }
  if (index === -1) {
    index = resultIds.findIndex(r => r.slug.includes(current.slug) || current.slug.includes(r.slug));
  }
  if (index === -1) {
    return { prev: null, next: null };
  }

  return {
    prev: index > 0 ? resultIds[index - 1] : null,
    next: index < resultIds.length - 1 ? resultIds[index + 1] : null,
    position: index + 1,
    total: resultIds.length
  };
}

export interface NavigationStoreOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  storageKey: string;
  onError?: (message: string, error: unknown) => void;
}

/** Saves and loads the navigation context in storage; without storage nothing is kept. */
export function createNavigationContext({ storage, storageKey, onError }: NavigationStoreOptions) {
  return {
    save(context: NavigationContext): void {
      try {
        storage?.setItem(storageKey, JSON.stringify(context));
      } catch (error) {
        onError?.('Error saving navigation context', error);
      }
    },
    load(): NavigationContext | null {
      try {
        const text = storage?.getItem(storageKey);
        if (!text) return null;
        const context = JSON.parse(text);
        const valid = typeof context?.source === 'string' && Array.isArray(context.refs) && Number.isInteger(context.position);
        return valid ? context : null;
      } catch (error) {
        onError?.('Error loading navigation context', error);
        return null;
      }
    }
  };
}

export interface ResolvedNeighbours {
  prev: NavigationEntry | null;
  next: NavigationEntry | null;
  position: number;
  total: number;
}

/**
 * Resolves only the two records beside the one being viewed. Returns null (no prev/next) when the
 * list is from another build or another record, or its source has no resolver.
 */
export async function resolveNeighbours(
  context: NavigationContext | null,
  current: { buildId: string; slug: string },
  resolverFor: (source: string) => Promise<NavigationResolver | undefined>
): Promise<ResolvedNeighbours | null> {
  if (!context || context.buildId !== current.buildId || context.slug !== current.slug) return null;
  const { refs, position } = context;
  if (position < 0 || position >= refs.length) return null;
  const resolve = await resolverFor(context.source);
  if (!resolve) return null;
  const [prev, next] = await Promise.all([
    position > 0 ? resolve(refs[position - 1]) : null,
    position < refs.length - 1 ? resolve(refs[position + 1]) : null
  ]);
  return { prev, next, position: position + 1, total: refs.length };
}
