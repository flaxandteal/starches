import { describe, expect, it, vi } from 'vitest';
import { createPagefindResolver } from '../src/navigation-source.js';

describe('createPagefindResolver', () => {
  it('reads one card per ref and returns slug and title', async () => {
    const cards = { get: vi.fn(async (hash: string) => ({ slug: `slug_${hash}`, title: `Title ${hash}`, other: 1 })) };
    const resolve = createPagefindResolver(cards);
    expect(await resolve('en_a')).toEqual({ slug: 'slug_en_a', title: 'Title en_a' });
    expect(cards.get).toHaveBeenCalledTimes(1);
    expect(cards.get).toHaveBeenCalledWith('en_a');
  });
});
