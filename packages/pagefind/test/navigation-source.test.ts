import { describe, expect, it, vi } from 'vitest';
import { createPagefindResolver } from '../src/navigation-source.js';

describe('createPagefindResolver', () => {
  it('loads one fragment per ref and returns slug and title', async () => {
    const getById = vi.fn(async (hash: string) => ({ meta: { slug: `slug_${hash}`, title: `Title ${hash}`, other: 1 } }));
    const resolve = createPagefindResolver(getById);
    expect(await resolve('en_a')).toEqual({ slug: 'slug_en_a', title: 'Title en_a' });
    expect(getById).toHaveBeenCalledTimes(1);
    expect(getById).toHaveBeenCalledWith('en_a');
  });
});
