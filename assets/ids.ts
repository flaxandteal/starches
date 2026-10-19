import { loadManifest, outputUrl } from './manifest';
import { debugError } from './debug';

export interface AssetRef {
  id: string | null;
  slug: string;
}

type IdIndex = Map<string, AssetRef>;

let idIndex: Promise<IdIndex> | null = null;

async function fetchIdIndex(): Promise<IdIndex> {
  const index: IdIndex = new Map();
  try {
    const response = await fetch(outputUrl(await loadManifest(), 'ids', '/ids.json'));
    if (!response.ok) return index;
    for (const [hash, id, slug] of await response.json()) {
      index.set(hash, { id, slug });
    }
  } catch (e) {
    debugError('Could not load ids.json:', e);
  }
  return index;
}

/** Looks up a Pagefind hash in ids.json, which is fetched on the first call only. */
export async function refForHash(hash: string): Promise<AssetRef | undefined> {
  idIndex ??= fetchIdIndex();
  return (await idIndex).get(hash);
}

/** Refs for search results in result order; data() is only called for hashes ids.json lacks (map-only results, old builds). */
export async function collectResultRefs(results: { id: string; data(): Promise<any> }[]): Promise<AssetRef[]> {
  const refs: AssetRef[] = [];
  for (const result of results) {
    let ref = await refForHash(result.id);
    if (!ref) {
      try {
        const meta = (await result.data()).meta;
        ref = { id: meta.resourceinstanceid ?? null, slug: meta.slug };
      } catch (e) {
        debugError('Error getting result data:', e);
        continue;
      }
    }
    if (ref.slug) refs.push(ref);
  }
  return refs;
}
