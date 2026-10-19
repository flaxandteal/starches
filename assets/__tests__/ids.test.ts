import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../debug', () => ({ debug: () => {}, debugWarn: () => {}, debugError: () => {} }));
vi.mock('../manifest', () => ({ loadManifest: async () => null, outputUrl: (_m: unknown, _k: string, fallback: string) => fallback }));

const entries = [['h1', 'id-1', 'slug_1', 0], ['h2', 'id-2', 'slug_2', 0]];
let fetchMock: ReturnType<typeof vi.fn>;
let ids: typeof import('../ids');

beforeEach(async () => {
  vi.resetModules();
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => entries }));
  vi.stubGlobal('fetch', fetchMock);
  ids = await import('../ids');
});

const result = (id: string, data = vi.fn()) => ({ id, data });

describe('refForHash', () => {
  it('returns id and slug from ids.json', async () => {
    expect(await ids.refForHash('h2')).toEqual({ id: 'id-2', slug: 'slug_2' });
    expect(await ids.refForHash('nope')).toBeUndefined();
  });

  it('fetches ids.json once, and not before the first call', async () => {
    expect(fetchMock).not.toHaveBeenCalled();
    await Promise.all([ids.refForHash('h1'), ids.refForHash('h2')]);
    await ids.refForHash('h1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/ids.json');
  });
});

describe('collectResultRefs', () => {
  it('calls no data() when every hash is in ids.json', async () => {
    const a = result('h1');
    const b = result('h2');
    expect(await ids.collectResultRefs([b, a])).toEqual([
      { id: 'id-2', slug: 'slug_2' },
      { id: 'id-1', slug: 'slug_1' }
    ]);
    expect(a.data).not.toHaveBeenCalled();
    expect(b.data).not.toHaveBeenCalled();
  });

  it('falls back to data() for a hash not in ids.json', async () => {
    const map = result('m', vi.fn(async () => ({ meta: { resourceinstanceid: 'id-m', slug: 'slug_m' } })));
    expect(await ids.collectResultRefs([result('h1'), map])).toEqual([
      { id: 'id-1', slug: 'slug_1' },
      { id: 'id-m', slug: 'slug_m' }
    ]);
    expect(map.data).toHaveBeenCalledTimes(1);
  });

  it('falls back to data() when ids.json is missing', async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const r = result('h1', vi.fn(async () => ({ meta: { slug: 'slug_1' } })));
    expect(await ids.collectResultRefs([r])).toEqual([{ id: null, slug: 'slug_1' }]);
    expect(r.data).toHaveBeenCalledTimes(1);
  });
});
