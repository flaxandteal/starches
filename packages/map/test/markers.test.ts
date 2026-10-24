import { describe, expect, it, vi } from 'vitest';

import { buildMarkers as build } from '../src/markers.js';

const buildMarkers = (fg: any, results: any[], fb: any, max: number) => build(fg, results, fb, max, async (url) => `/q${url}`, () => {});

const emptyFg = () => ({ type: 'FeatureCollection' as const, features: [] as any[] });
const located = (n: number) => ({
  pointOf: (hash: string) => {
    const i = Number(hash.slice(1));
    return i < n ? { point: [i, i + 0.5] as [number, number], category: `cat${i}` } : undefined;
  },
}) as any;
const result = (hash: string) => ({ id: hash, data: vi.fn() });

describe('buildMarkers', () => {
  it('draws located results without calling data()', async () => {
    const results = Array.from({ length: 300 }, (_, i) => result(`h${i}`));
    const fg = await buildMarkers(emptyFg(), results, located(300), 500);
    expect(fg.features).toHaveLength(300);
    expect(fg.features[7]).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [7, 7.5] },
      properties: { hash: 'h7', category: 'cat7' },
    });
    for (const r of results) expect(r.data).not.toHaveBeenCalled();
  });

  it('falls back to data() only for results with no point', async () => {
    const mapOnly = result('h5');
    mapOnly.data.mockResolvedValue({
      url: '/asset/x',
      meta: { location: '[1.5,2.5]', slug: 'mapped', title: 'T', rawContent: 'D', Category: '["Hall"]' },
    });
    const first = result('h0');
    const fg = await buildMarkers(emptyFg(), [first, mapOnly], located(1), 10);
    expect(first.data).not.toHaveBeenCalled();
    expect(mapOnly.data).toHaveBeenCalledTimes(1);
    expect(fg.features.map(f => f.properties.hash ?? f.properties.slug)).toEqual(['h0', 'mapped']);
    expect(fg.features[1].properties).toEqual({ slug: 'mapped', title: 'T', description: 'D', url: '/q/asset/x', category: 'Hall' });
  });

  it('keeps existing markers that are still in the results and drops the rest', async () => {
    const fg = emptyFg();
    await buildMarkers(fg, [result('h0'), result('h1')], located(5), 10);
    await buildMarkers(fg, [result('h1'), result('h2')], located(5), 10);
    expect(fg.features.map(f => f.properties.hash).sort()).toEqual(['h1', 'h2']);
  });

  it('draws every located result past maxMapPoints without calling data()', async () => {
    const results = Array.from({ length: 1000 }, (_, i) => result(`h${i}`));
    const fg = await buildMarkers(emptyFg(), results, located(1000), 300);
    expect(fg.features).toHaveLength(1000);
    for (const r of results) expect(r.data).not.toHaveBeenCalled();
  });

  it('fetches at most maxMapPoints results the index cannot place', async () => {
    const results = Array.from({ length: 400 }, (_, i) => result(`h${i}`));
    for (const r of results) r.data.mockResolvedValue({ url: '/a', meta: { location: '[1,2]', slug: r.id } });
    const fg = await buildMarkers(emptyFg(), results, located(0), 300);
    expect(results.filter(r => r.data.mock.calls.length).length).toBe(300);
    expect(fg.features).toHaveLength(300);
  });
});
