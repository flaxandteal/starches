import { describe, expect, it, vi } from 'vitest';
import { createCardStore } from '../src/card-store.js';

const files: Record<string, unknown> = {
  '/cards/cards.json': { h1: { title: 'One' }, h2: { title: 'Two' } },
  '/cards/index.json': { h1: 0, h2: 1 },
  '/cards/0.json': { h1: { title: 'One' } },
  '/cards/1.json': { h2: { title: 'Two' } },
};
const fetcher = () => vi.fn(async (url: string) => ({
  ok: url in files,
  status: url in files ? 200 : 404,
  json: async () => files[url],
}));
const single = { outputs: { cards: { store: 'single', path: 'cards/cards.json' } } } as any;
const sharded = { outputs: { cards: { store: 'sharded', path: 'cards/{shard}.json', index: 'cards/index.json', shardSize: 1 } } } as any;

describe('createCardStore', () => {
  it('single mode fetches the one file once, however many cards and concurrent calls', async () => {
    const fetch = fetcher();
    const cards = createCardStore({ manifest: single, fetch });
    const [a, b] = await Promise.all([cards.get('h1'), cards.get('h2')]);
    await cards.get('h1');
    expect(a).toEqual({ title: 'One' });
    expect(b).toEqual({ title: 'Two' });
    expect(fetch.mock.calls).toEqual([['/cards/cards.json']]);
  });

  it('sharded mode fetches the index once and each shard once', async () => {
    const fetch = fetcher();
    const cards = createCardStore({ manifest: Promise.resolve(sharded), fetch });
    await Promise.all([cards.get('h1'), cards.get('h1'), cards.get('h2')]);
    await cards.get('h2');
    expect(fetch.mock.calls.map(([url]) => url).sort()).toEqual(['/cards/0.json', '/cards/1.json', '/cards/index.json']);
  });

  it('rejects for an unknown hash, a missing file and a manifest without a store', async () => {
    await expect(createCardStore({ manifest: single, fetch: fetcher() }).get('nope')).rejects.toThrow('No card for nope');
    const missing = { outputs: { cards: { store: 'single', path: 'cards/gone.json' } } } as any;
    await expect(createCardStore({ manifest: missing, fetch: fetcher() }).get('h1')).rejects.toThrow('404');
    await expect(createCardStore({ manifest: null, fetch: fetcher() }).get('h1')).rejects.toThrow('no card store');
  });

  it('retries a file whose fetch failed, rather than caching the failure', async () => {
    const fetch = fetcher();
    fetch.mockRejectedValueOnce(new Error('offline'));
    const cards = createCardStore({ manifest: single, fetch });
    await expect(cards.get('h1')).rejects.toThrow('offline');
    expect(await cards.get('h1')).toEqual({ title: 'One' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
