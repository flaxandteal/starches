import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NavigationContext } from '@starches/contracts/runtime';
import { createNavigationContext, resolveNeighbours } from '../src/navigation.js';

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
