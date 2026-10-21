import type { AssetRef } from '@starches/contracts/runtime';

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
