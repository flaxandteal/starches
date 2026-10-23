import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetRef, NavigationContext, ResourceId } from '@starches/contracts/runtime';
import { createNavigationContext, neighbours, resolveNeighbours } from '../src/navigation.js';

const ref = (id: string | null, slug: string): AssetRef => ({ id: id as ResourceId | null, slug });
const list = [ref('id-a', 'alpha'), ref('id-b', 'beta'), ref('id-c', 'gamma')];

describe('neighbours', () => {
  it('first has no prev', () => {
    expect(neighbours(list, list[0])).toEqual({ prev: null, next: list[1], position: 1, total: 3 });
  });

  it('middle has both', () => {
    expect(neighbours(list, list[1])).toEqual({ prev: list[0], next: list[2], position: 2, total: 3 });
  });

  it('last has no next', () => {
    expect(neighbours(list, list[2])).toEqual({ prev: list[1], next: null, position: 3, total: 3 });
  });

  it('missing gives nulls only', () => {
    expect(neighbours(list, ref('zzz', 'nowhere'))).toEqual({ prev: null, next: null });
  });

  it('empty list gives nulls only', () => {
    expect(neighbours([], list[0])).toEqual({ prev: null, next: null });
  });

  it('id beats a different slug', () => {
    const found = neighbours(list, ref('id-b', 'alpha'));
    expect(found.position).toBe(2);
  });

  it('matches an exact slug when the current id is null', () => {
    expect(neighbours(list, ref(null, 'gamma')).position).toBe(3);
  });

  it('exact slug beats a substring match', () => {
    const items = [ref(null, 'fort-north'), ref(null, 'fort')];
    expect(neighbours(items, ref(null, 'fort')).position).toBe(2);
  });

  it('falls back to a slug substring', () => {
    expect(neighbours(list, ref(null, 'gamma-extra')).position).toBe(3);
    expect(neighbours([ref(null, 'alpha-long')], ref(null, 'alpha')).position).toBe(1);
  });

  it('does not substring-match ids', () => {
    const items = [ref('abcdef', 'one')];
    expect(neighbours(items, ref('abc', 'two'))).toEqual({ prev: null, next: null });
  });
});

const context = (over: Partial<NavigationContext> = {}): NavigationContext => ({
  source: 'pagefind', buildId: 'b1', refs: ['h0', 'h1', 'h2', 'h3'], position: 1, slug: 's1', backUrl: '/search/?searchTerm=house', ...over
});
const current = { buildId: 'b1', slug: 's1' };

describe('createNavigationContext', () => {
  const store = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  };

  it('saves and loads a context', () => {
    const nav = createNavigationContext({ storage: store(), storageKey: 'k' });
    expect(nav.load()).toBeNull();
    nav.save(context());
    expect(nav.load()).toEqual(context());
  });

  it('ignores stored values of another shape', () => {
    const storage = store();
    storage.setItem('k', JSON.stringify({ resultIds: [], searchParams: {}, timestamp: 1 }));
    expect(createNavigationContext({ storage, storageKey: 'k' }).load()).toBeNull();
    storage.setItem('k', 'not json');
    const onError = vi.fn();
    expect(createNavigationContext({ storage, storageKey: 'k', onError }).load()).toBeNull();
    expect(onError).toHaveBeenCalled();
  });

  it('keeps nothing without storage', () => {
    const nav = createNavigationContext({ storageKey: 'k' });
    nav.save(context());
    expect(nav.load()).toBeNull();
  });
});

describe('resolveNeighbours', () => {
  const resolve = vi.fn(async (ref: string) => ({ slug: `slug-${ref}`, title: `Title ${ref}` }));
  const resolverFor = async (source: string) => (source === 'pagefind' ? resolve : undefined);
  beforeEach(() => resolve.mockClear());

  it('resolves exactly the two neighbours', async () => {
    const found = await resolveNeighbours(context(), current, resolverFor);
    expect(found).toEqual({
      prev: { slug: 'slug-h0', title: 'Title h0' },
      next: { slug: 'slug-h2', title: 'Title h2' },
      position: 2,
      total: 4
    });
    expect(resolve.mock.calls.map(([ref]) => ref)).toEqual(['h0', 'h2']);
  });

  it('loads one neighbour at either end', async () => {
    const first = await resolveNeighbours(context({ position: 0 }), current, resolverFor);
    expect(first).toMatchObject({ prev: null, next: { slug: 'slug-h1' }, position: 1 });
    const last = await resolveNeighbours(context({ position: 3 }), current, resolverFor);
    expect(last).toMatchObject({ prev: { slug: 'slug-h2' }, next: null, position: 4 });
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it('hides prev/next when the build changed', async () => {
    expect(await resolveNeighbours(context({ buildId: 'b0' }), current, resolverFor)).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it('hides prev/next when the source has no resolver', async () => {
    expect(await resolveNeighbours(context({ source: 'map' }), current, resolverFor)).toBeNull();
  });

  it('hides prev/next when the page is not the record the list pointed at', async () => {
    expect(await resolveNeighbours(context(), { buildId: 'b1', slug: 'other' }, resolverFor)).toBeNull();
  });

  it('hides prev/next without a context or with a position outside the list', async () => {
    expect(await resolveNeighbours(null, current, resolverFor)).toBeNull();
    expect(await resolveNeighbours(context({ position: 9 }), current, resolverFor)).toBeNull();
  });
});
