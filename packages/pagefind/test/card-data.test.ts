import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreApi } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { defaultCardData, loadCard } from '../src/card-data.js';

// A fresh site instance per test; the page's one instance is module state.
const fresh = vi.hoisted(() => ({ instance: undefined as CoreApi | undefined }));
// By file path: core's own callSwappable reads the instance from this module, which no door can reach.
vi.mock('/packages/core/src/create-instance.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@starches/core')>();
  return { ...actual, siteInstance: () => (fresh.instance ??= actual.createSiteInstance()) };
});

const record = { title: 'A chapel', url: '/asset/?slug=a_1', slug: 'a_1', rawContent: ' By the quay ', location: '{"lat":1}', registerId: 'R7' };
const cards = { get: vi.fn(async (_hash: string) => record) };
const searchQuery = async (path: string) => `/search${path}`;
const card = () => loadCard('h1', cards, searchQuery);

beforeEach(() => {
  fresh.instance = undefined;
});

describe('defaultCardData', () => {
  it('builds the card fields from the stored card, fetched by hash', async () => {
    expect(await card()).toMatchObject({
      title: 'A chapel',
      url: '/search/asset/?slug=a_1',
      excerpt: 'By the quay',
      location: { lat: 1 },
      slug: 'a_1',
    });
    expect(cards.get).toHaveBeenCalledWith('h1');
  });
});

describe('cardData swap', () => {
  it('lets a site wrap the default and add a field', async () => {
    siteInstance().provide('cardData', async (c: typeof record, q: typeof searchQuery) => ({
      ...(await defaultCardData(c, q)),
      heritageId: c.registerId,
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
