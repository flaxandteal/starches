import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { brand } from '../generated/brand';

const TODAY_MANIFEST = {
  formatVersion: 1,
  outputs: {
    text: { path: 'pagefind' },
    spatial: { path: 'flatbush.bin', ids: 'flatbush.json' },
    features: { path: 'fgb/global-assets.fgb' },
    registerFeatures: { path: 'fgb/{registry}.fgb', index: 'fgb/index.json' },
    records: { path: 'definitions/business_data/{slug}.json' },
    recordIndex: { path: 'definitions/business_data/_{graphid}.json' },
    graphs: { path: 'definitions/graphs/resource_models/{name}.json', index: 'definitions/graphs/_all.json' },
    reference: { path: 'definitions/reference_data/collections/{id}.json' },
  },
};

const GRAPH = 'graph-1';
const MOVED_MANIFEST = {
  formatVersion: 1,
  outputs: {
    text: { path: 'search' },
    spatial: { path: 'geo/points.bin', ids: 'geo/points.json' },
    features: { path: 'geo/all.fgb' },
    registerFeatures: { path: 'geo/reg-{registry}.fgb', index: 'geo/regs.json' },
    records: { path: 'data/{slug}.json' },
    recordIndex: { path: 'data/_idx_{graphid}.json' },
    graphs: { path: 'models/{name}.json', index: 'models/all.json' },
    reference: { path: 'refs/{id}.json' },
  },
  models: { [GRAPH]: { name: 'Vessel', template: '/templates/vessel.md', slugPrefixes: ['MAR', 'MAL'] } },
};

function mockFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => ({
    ok: status === 200,
    status,
    json: async () => body,
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function clearShared() {
  delete (globalThis as any)[Symbol.for(`${brand.slug}:manifest`)];
}

// The manifest request starts when the module loads, so each test loads a fresh copy after mocking fetch.
async function load(body: unknown, status = 200) {
  const fetchMock = mockFetch(body, status);
  clearShared();
  vi.resetModules();
  const m = await import('../manifest');
  return { m, manifest: await m.loadManifest(), fetchMock };
}

function paths(m: typeof import('../manifest'), manifest: Awaited<ReturnType<typeof m.loadManifest>>) {
  const client = m.definitionsClient(manifest, { recordIndex: true }) as any;
  return {
    urls: [
      m.outputUrl(manifest, 'spatial', '/flatbush.bin'),
      m.outputUrl(manifest, 'spatial.ids', '/flatbush.json'),
      m.outputUrl(manifest, 'features', '/fgb/global-assets.fgb'),
      m.outputUrl(manifest, 'registerFeatures.index', '/fgb/index.json'),
      m.outputUrl(manifest, 'registerFeatures', '/fgb/local.fgb', { registry: 'local' }),
    ],
    definitions: [
      client.allGraphFile(),
      client.graphToGraphFile({ name: 'Heritage Asset' }),
      client.resourceIdToFile('abc'),
      client.collectionIdToFile('col'),
      client.graphIdToResourcesFiles(GRAPH),
      m.recordIndexPath(manifest, GRAPH),
    ],
  };
}

const TODAY_STRINGS = {
  urls: ['/flatbush.bin', '/flatbush.json', '/fgb/global-assets.fgb', '/fgb/index.json', '/fgb/local.fgb'],
  definitions: [
    'definitions/graphs/_all.json',
    'definitions/graphs/resource_models/Heritage Asset.json',
    'definitions/business_data/abc.json',
    'definitions/reference_data/collections/col.json',
    ['definitions/business_data/_graph-1.json'],
    'definitions/business_data/_graph-1.json',
  ],
};

describe('manifest', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main></main>';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("missing manifest gives null and today's paths", async () => {
    const { m, manifest } = await load({}, 404);
    expect(manifest).toBeNull();
    expect(paths(m, manifest)).toEqual(TODAY_STRINGS);
    expect(m.templateForGraph(manifest, GRAPH, '/t.md')).toBe('/t.md');
  });

  it("today's-layout manifest gives today's exact strings", async () => {
    const { m, manifest } = await load(TODAY_MANIFEST);
    expect(manifest).not.toBeNull();
    expect(paths(m, manifest)).toEqual(TODAY_STRINGS);
  });

  it('uses manifest paths when they differ', async () => {
    const { m, manifest } = await load(MOVED_MANIFEST);
    expect(paths(m, manifest)).toEqual({
      urls: ['/geo/points.bin', '/geo/points.json', '/geo/all.fgb', '/geo/regs.json', '/geo/reg-local.fgb'],
      definitions: [
        'models/all.json',
        'models/Heritage Asset.json',
        'data/abc.json',
        'refs/col.json',
        ['data/_idx_graph-1.json'],
        'data/_idx_graph-1.json',
      ],
    });
  });

  it('fetches the manifest once', async () => {
    const { m, fetchMock } = await load(TODAY_MANIFEST);
    await m.loadManifest();
    paths(m, await m.loadManifest());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`/${brand.manifestFile}`);
  });

  it('major version mismatch shows an alert and logs', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { manifest } = await load({ ...TODAY_MANIFEST, formatVersion: 2 });
    expect(manifest).toBeNull();
    const alert = document.querySelector('main [role="alert"]');
    expect(alert?.textContent).toContain('formatVersion 2');
    expect(error).toHaveBeenCalled();
  });

  it('graphIdForSlug matches slugPrefixes and returns null without a manifest', async () => {
    const { m, manifest } = await load(MOVED_MANIFEST);
    expect(m.hasSlugPrefixes(manifest)).toBe(true);
    expect(m.graphIdForSlug(manifest, 'MAR123')).toBe(GRAPH);
    expect(m.graphIdForSlug(manifest, 'MAL9')).toBe(GRAPH);
    expect(m.graphIdForSlug(manifest, 'HER1')).toBeNull();
    expect(m.graphIdForSlug(null, 'MAR123')).toBeNull();
    expect(m.hasSlugPrefixes(null)).toBe(false);
  });

  it('templateForGraph prefers the manifest template, else the fallback', async () => {
    const { m, manifest } = await load(MOVED_MANIFEST);
    expect(m.templateForGraph(manifest, GRAPH, '/old.md')).toBe('/templates/vessel.md');
    expect(m.templateForGraph(manifest, 'other', '/old.md')).toBe('/old.md');
    expect(m.templateForGraph(manifest, 'other')).toBeUndefined();
  });

  it('two bundles on one page share one manifest request', async () => {
    const fetchMock = mockFetch(TODAY_MANIFEST);
    clearShared();
    vi.resetModules();
    const first = await import('../manifest');
    vi.resetModules();
    const second = await import('../manifest');
    expect(second).not.toBe(first);
    const [a, b] = await Promise.all([first.loadManifest(), second.loadManifest()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(TODAY_MANIFEST);
    expect(b).toBe(a);
  });

  it('shows one version alert for two bundles', async () => {
    mockFetch({ ...TODAY_MANIFEST, formatVersion: 2 });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    clearShared();
    vi.resetModules();
    const first = await import('../manifest');
    vi.resetModules();
    const second = await import('../manifest');
    await Promise.all([first.loadManifest(), second.loadManifest()]);
    expect(document.querySelectorAll('[role=alert]')).toHaveLength(1);
  });

  describe('filter labels', () => {
    const LABELS = { registry: { mar: 'Maritime' } };

    // Answers the manifest and labels URLs separately; any other URL is a 404.
    async function loadLabels(manifest: unknown, labelsUrl: string, labelsStatus = 200) {
      const fetchMock = vi.fn(async (url: string) => {
        const [ok, body] =
          url === `/${brand.manifestFile}` ? [manifest !== null, manifest] : [url === labelsUrl && labelsStatus === 200, LABELS];
        return { ok, status: ok ? 200 : 404, json: async () => body };
      });
      vi.stubGlobal('fetch', fetchMock);
      clearShared();
      vi.resetModules();
      const m = await import('../manifest');
      const labels = await m.loadFilterLabels(await m.loadManifest());
      const labelRequests = fetchMock.mock.calls.map(([url]) => url).filter((url) => url !== `/${brand.manifestFile}`);
      return { labels, labelRequests };
    }

    it('filter labels come from the manifest path', async () => {
      const manifest = { ...TODAY_MANIFEST, outputs: { ...TODAY_MANIFEST.outputs, filterLabels: { path: 'search/labels.json' } } };
      const { labels, labelRequests } = await loadLabels(manifest, '/search/labels.json');
      expect(labels).toEqual(LABELS);
      expect(labelRequests).toEqual(['/search/labels.json']);
    });

    it('filter labels use the root path when there is no manifest', async () => {
      const { labels, labelRequests } = await loadLabels(null, '/pagefind/filter-labels.json');
      expect(labels).toEqual(LABELS);
      expect(labelRequests).toEqual(['/pagefind/filter-labels.json']);
    });

    it('no labels request when the manifest lists none', async () => {
      const { labels, labelRequests } = await loadLabels(TODAY_MANIFEST, '/pagefind/filter-labels.json');
      expect(labels).toEqual({});
      expect(labelRequests).toEqual([]);
    });

    it('a missing labels file gives no labels', async () => {
      const manifest = { ...TODAY_MANIFEST, outputs: { ...TODAY_MANIFEST.outputs, filterLabels: { path: 'search/labels.json' } } };
      const { labels, labelRequests } = await loadLabels(manifest, '/search/labels.json', 404);
      expect(labels).toEqual({});
      expect(labelRequests).toEqual(['/search/labels.json']);
    });
  });
});
