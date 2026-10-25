import { beforeEach, describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { defaultCardData, loadCard } from '../src/card-data.js';

const result = {
  data: async () => ({
    url: '/asset/?slug=a_1',
    meta: { title: 'A chapel', slug: 'a_1', rawContent: ' By the quay ', location: '{"lat":1}', registerId: 'R7' },
  }),
};
const searchQuery = async (path: string) => `/search${path}`;
const card = () => loadCard(result, searchQuery);

beforeEach(() => {
  delete (globalThis as any)[Symbol.for(`${brand.slug}:instance`)];
});

describe('defaultCardData', () => {
  it('builds the card fields from the result', async () => {
    expect(await card()).toMatchObject({
      title: 'A chapel',
      url: '/search/asset/?slug=a_1',
      excerpt: 'By the quay',
      location: { lat: 1 },
      slug: 'a_1',
    });
  });
});

describe('cardData swap', () => {
  it('lets a site wrap the default and add a field', async () => {
    siteInstance().provide('cardData', async (r: typeof result, q: typeof searchQuery) => ({
      ...(await defaultCardData(r, q)),
      heritageId: (await r.data()).meta.registerId,
    }));
    expect(await card()).toMatchObject({ title: 'A chapel', heritageId: 'R7' });
  });

  it('passes a markup-looking string through as data', async () => {
    siteInstance().provide('cardData', async () => ({ title: '<img src=x onerror=alert(1)>' }));
    expect(await card()).toEqual({ title: '<img src=x onerror=alert(1)>' });
  });

  it('falls back to the default and emits error when the swap throws', async () => {
    const errors: Error[] = [];
    siteInstance().on('error', (e) => errors.push(e));
    siteInstance().provide('cardData', async () => { throw new Error('boom'); });
    expect(await card()).toMatchObject({ title: 'A chapel' });
    expect(errors).toHaveLength(1);
  });
});
