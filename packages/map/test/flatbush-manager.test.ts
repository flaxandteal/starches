// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const features: any[] = [];
const loadFragment = vi.fn();

vi.mock('flatgeobuf/lib/mjs/geojson.js', () => ({
  deserialize: async function* () { yield* features; },
}));

const { FlatbushManager } = await import('../src/flatbush-manager.js');
const { default: Flatbush } = await import('flatbush');
const { createSpatial } = await import('../src/spatial.js');

const host = {
  searchQuery: async (path: string | null) => path ?? '',
  loadFragment,
  outputUrl: async (_key: string, fallback: string) => fallback,
  popupTemplate: Promise.resolve(null),
  debugWarn: () => {},
  debugError: () => {},
};
const newManager = () => new FlatbushManager({ emit: () => {} } as any, host);

const geometry = { type: 'Point', coordinates: [0, 0] };

async function filtered() {
  const fb = newManager();
  const index = new Flatbush(1);
  index.add(0, 0, 0, 0);
  index.finish();
  const readFeatures = (async () => new Response(new Uint8Array(0))) as unknown as typeof fetch;
  fb.spatial = createSpatial(index, [['near', 1]], '/fgb/global-assets.fgb', readFeatures);
  document.body.innerHTML = '<div id="filter-warning"></div>';
  fb.filter([-1, -1, 1, 1]);
  return (await fb.getFiltered(true)) as any[];
}

beforeEach(() => {
  features.length = 0;
  loadFragment.mockReset();
  vi.stubGlobal('fetch', vi.fn());
});

describe('getFiltered(true)', () => {
  it('slim feature: id is the hash and data() loads the fragment', async () => {
    features.push({ geometry, properties: { hash: 'en_abc', regcode: 3, filters: { tags: ['t'] } } });
    loadFragment.mockResolvedValue({ content: 'A chapel', meta: { title: 'A chapel' } });
    const [result] = await filtered();
    expect(result.id).toBe('en_abc');
    expect(result.filters).toEqual({ tags: ['t'] });
    expect(loadFragment).not.toHaveBeenCalled();
    expect(await result.data()).toEqual({ content: 'A chapel', meta: { title: 'A chapel' }, excerpt: 'A chapel' });
    expect(loadFragment).toHaveBeenCalledWith('en_abc');
  });

  it('record-keyed feature: id is the record id from the properties and data() needs no fetch', async () => {
    const properties = { id: '11111111-aaaa', url: '/asset/?slug=a', content: 'A chapel', meta: { title: 'A chapel' }, filters: {} };
    features.push({ geometry, properties });
    const [result] = await filtered();
    expect(result.id).toBe('11111111-aaaa');
    expect(await result.data()).toEqual({ ...properties, excerpt: 'A chapel' });
    expect(loadFragment).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fat feature: data() returns the FGB properties with no fetch', async () => {
    const properties = { url: '/asset/?slug=a', content: 'A chapel', meta: { title: 'A chapel' }, filters: {} };
    features.push({ id: 'en_fat', geometry, properties });
    const [result] = await filtered();
    expect(result.id).toBe('en_fat');
    expect(await result.data()).toEqual({ ...properties, excerpt: 'A chapel' });
    expect(loadFragment).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

function withIndex(locs: any[]) {
  const index = new Flatbush(3);
  index.add(1, 2, 1, 2);
  index.add(3, 4, 3, 4);
  index.add(5, 6, 5, 6);
  index.finish();
  const fb = newManager();
  fb.spatial = createSpatial(index, locs, '/fgb/global-assets.fgb');
  return fb;
}

describe('pointOf', () => {
  it('reads points from the loaded index', () => {
    const fb = withIndex([['a', 7, 'Church'], ['b', 7, null], ['c', 8, 'Hall']]);
    expect(fb.pointOf('a')).toEqual({ point: [1, 2], category: 'Church' });
    expect(fb.pointOf('b')).toEqual({ point: [3, 4], category: null });
    expect(fb.pointOf('c')).toEqual({ point: [5, 6], category: 'Hall' });
    expect(fb.pointOf('nope')).toBeUndefined();
  });

  it('returns nothing for a two-column (old) flatbush.json', () => {
    const fb = withIndex([['a', 7], ['b', 7], ['c', 8]]);
    expect(fb.pointOf('a')).toBeUndefined();
  });
});

describe('initialize with a failed index load', () => {
  it('returns false but nearest still reads the FGB', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response('', { status: url.endsWith('.fgb') ? 200 : 404 })));
    features.push({ geometry, properties: { regcode: 3 }, type: 'Feature' });
    document.body.innerHTML = '<div id="filter-warning"></div>';
    const fb = newManager();
    expect(await fb.initialize('/flatbush.bin')).toBe(false);
    expect(await fb.nearest([0, 0], 3)).toBeDefined();
  });
});
