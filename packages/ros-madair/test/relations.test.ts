import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRelations, type EngineModule } from '../src/index.js';

const BASE = 'https://x.test/';
const INDEX = 'https://x.test/index/';
const uri = (id: string) => `${BASE}resource/${id}`;

interface FakeOptions {
  withMeta?: boolean;
  quads?: Array<{ pred_uri: string; page_o: number }>;
  records?: Record<string, unknown[]>;
  pages?: Array<Record<string, unknown>>;
  resourcePage?: Record<string, number>;
  info?: Record<string, unknown>;
  pageResources?: Record<number, unknown[]>;
}

function fakeEngine(o: FakeOptions = {}) {
  const withMeta = o.withMeta ?? true;
  const calls = { loads: 0, metaCalls: [] as number[], active: 0, maxActive: 0 };
  class SparqlStore {
    loadSummary = async () => {};
    pageMetaJson = () => JSON.stringify(o.pages ?? [{ page_id: 1 }, { page_id: 2 }]);
    pageForResource = (u: string) => {
      const id = u.split('/resource/').pop()!;
      const page = (o.resourcePage ?? {})[id] ?? (id === 'me' ? 1 : undefined);
      return page === undefined ? null : JSON.stringify({ page_id: page });
    };
    lookupTerm = (u: string) => (u === uri('me') ? 7 : null);
    summaryFromPage = () => JSON.stringify(o.quads ?? []);
    loadPredicateRecords = async (_p: number, pred: string) => JSON.stringify((o.records ?? {})[pred] ?? []);
    resourceInfo = (u: string) => {
      const i = (o.info ?? {})[u];
      return i ? JSON.stringify(i) : null;
    };
    loadResourceMeta = withMeta
      ? async (pid: number) => {
          calls.metaCalls.push(pid);
          calls.active++;
          calls.maxActive = Math.max(calls.maxActive, calls.active);
          await new Promise((r) => setTimeout(r, 1));
          calls.active--;
          return JSON.stringify((o.pageResources ?? {})[pid] ?? []);
        }
      : undefined;
  }
  const engine: EngineModule = {
    default: async () => {},
    SparqlStore: SparqlStore as unknown as EngineModule['SparqlStore'],
  };
  const loadEngine = async () => {
    calls.loads++;
    return engine;
  };
  return { loadEngine, calls };
}

function make(o: FakeOptions, extra = {}) {
  const fake = fakeEngine(o);
  const relations = createRelations({
    wasmModule: 'unused',
    indexBaseUrl: INDEX,
    rdfBaseUri: BASE,
    loadEngine: fake.loadEngine,
    ...extra,
  });
  return { relations, ...fake };
}

afterEach(() => vi.unstubAllGlobals());

describe('related', () => {
  const fwd = `${BASE}node/has_part`;
  const rev = `!${BASE}node/part_of`;
  const base: FakeOptions = {
    quads: [
      { pred_uri: fwd, page_o: 2 },
      { pred_uri: rev, page_o: 0xffffffff },
      { pred_uri: `${BASE}node/year`, page_o: 0xffffffff },
    ],
    records: {
      [fwd]: [
        { subject_id: 7, object: uri('a') },
        { subject_id: 7, object: uri('a') },
        { subject_id: 8, object: uri('other') },
        { subject_id: 7, object: 'literal' },
      ],
      [rev]: [{ subject_id: 7, object: uri('b') }],
      [`${BASE}node/year`]: [{ subject_id: 7, object: uri('c') }],
    },
    resourcePage: { a: 2, b: 1 },
    info: {
      [uri('a')]: { name: 'Alpha', slug: 'alpha', model: 'g1' },
      [uri('b')]: { name: 'Beta', slug: 'beta', model: 'g2' },
    },
  };

  it('returns de-duplicated outgoing and incoming links, ignoring sentinel literals', async () => {
    const { relations } = make(base);
    const out = await relations.related('me');
    expect(out).toEqual([
      { predicate: 'has part', resourceId: 'a', slug: 'alpha', name: 'Alpha', direction: 'outgoing', graphId: 'g1', modelName: 'g1' },
      { predicate: 'part of', resourceId: 'b', slug: 'beta', name: 'Beta', direction: 'incoming', graphId: 'g2', modelName: 'g2' },
    ]);
  });

  it('returns nothing for an unknown resource', async () => {
    const { relations } = make(base);
    expect(await relations.related('nobody')).toEqual([]);
  });

  it('reports discovered meta and loads each page once, one at a time', async () => {
    const onMetaDiscovered = vi.fn();
    const { relations, calls } = make(base, { onMetaDiscovered });
    await relations.related('me');
    expect(calls.metaCalls).toEqual([2, 1]);
    expect(calls.maxActive).toBe(1);
    expect(onMetaDiscovered).toHaveBeenCalledWith([
      { id: 'a', name: 'Alpha', slug: 'alpha', graphId: 'g1' },
      { id: 'b', name: 'Beta', slug: 'beta', graphId: 'g2' },
    ]);
  });

  it('falls back to resource_names.json when the engine has no loadResourceMeta', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ a: 'Alpha name' }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { relations } = make({ ...base, withMeta: false });
    const out = await relations.related('me');
    expect(fetchMock).toHaveBeenCalledWith(`${INDEX}resource_names.json`);
    expect(out.map((r) => [r.resourceId, r.name, r.slug])).toEqual([
      ['a', 'Alpha name', 'a'],
      ['b', 'b', 'b'],
    ]);
  });

  it('loads the engine once across related and modelResources', async () => {
    const { relations, calls } = make({ ...base, pages: [{ page_id: 1, graph_id: 'g1' }] });
    await relations.related('me');
    await relations.modelResources('g1');
    await relations.related('me');
    expect(calls.loads).toBe(1);
  });

  it('rejects query', async () => {
    const { relations } = make(base);
    await expect(relations.query({})).rejects.toThrow('v1 engine');
  });
});

describe('modelResources', () => {
  const pages = [
    { page_id: 1, graph_id: 'g1', resource_count: 2 },
    { page_id: 2, graph_id: 'g1', resource_count: 1 },
    { page_id: 3, graph_id: 'g1', resource_count: 9, is_shadow: true },
    { page_id: 4, graph_id: 'g2', resource_count: 5 },
  ];
  const pageResources = {
    1: [
      { uri: uri('z'), name: 'Zed' },
      { uri: uri('m'), name: 'Mid', slug: 'mid', model: 'g1' },
    ],
    2: [{ uri: uri('m'), name: 'Mid' }, { uri: uri('c'), name: 'Cee' }],
  };

  it('pages one model in order, skipping shadow pages and duplicates', async () => {
    const { relations, calls } = make({ pages, pageResources });
    const search = await relations.modelResources('g1');
    expect(search).toMatchObject({ totalResources: 3, pageCount: 2, loadedPages: 0, hasMore: true });

    const first = await search.loadNext();
    expect(first.map((r) => r.resourceId)).toEqual(['m', 'z']);
    expect(first[1]).toEqual({ resourceId: 'z', name: 'Zed', slug: 'z', model: undefined });
    expect(search).toMatchObject({ loadedPages: 1, hasMore: true });

    const next = await search.loadNext();
    expect(next.map((r) => r.resourceId)).toEqual(['c']);
    expect(search).toMatchObject({ loadedPages: 2, hasMore: false });
    expect(await search.loadNext()).toEqual([]);
    expect(calls.metaCalls).toEqual([1, 2]);
    expect(calls.maxActive).toBe(1);
  });
});
