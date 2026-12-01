// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const gm = vi.hoisted(() => ({
  wkrms: new Map([['Place', { graphId: 'g-place' }], ['Agent', { graphId: 'g-agent' }], ['Broken', { graphId: 'g-broken' }]]),
  loadGraph: async (_model: string) => ({ allSummaries: async () => [record('Zed Mill'), record('Abbey', 'Place'), record('Ash Barn')] }),
}));

vi.mock('../src/alizarin-loader.js', () => ({ client: {}, graphManager: {}, staticStore: {}, RDM: {}, viewModels: {}, wasmReady: Promise.resolve(), slugify: (text: string) => text.toLowerCase() }));
vi.mock('@starches/core/alizarin', () => ({ createRecords: () => ({ init: async () => gm }) }));
vi.mock('@starches/core/page', () => ({
  debug: () => {},
  definitionsClient: () => ({}),
  loadManifest: async () => ({}),
  recordIndexPath: (_manifest: unknown, graphId: string) => `index/${graphId}.json`,
}));

const attack = '<img src=x onerror="window.__xss = 1">';

function record(name: string, modelName = 'Heritage Asset') {
  return {
    __: { wkrm: { modelName } },
    id: Promise.resolve(`${name}-id`),
    getSlug: async () => name.toLowerCase().replace(/ /g, '-'),
    getName: async () => name,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('asset list', () => {
  it('shows a record name that holds markup as text', async () => {
    const { renderAssets } = await import('../src/asset-list-page');
    const host = document.createElement('div');
    await renderAssets([{ asset: record(attack), meta: { resourceinstanceid: '1', geometry: null, location: null, title: attack } }] as any, host);
    const link = host.querySelector('li a');
    expect(link?.textContent).toBe(attack);
    expect(link?.getAttribute('href')).toBe(`../asset/?slug=${attack.toLowerCase().replace(/ /g, '-')}&full=true`);
    expect(host.querySelector('h1')?.textContent).toBe('Heritage Asset');
    expect(host.querySelector('img')).toBeNull();
  });

  it('lists a model\'s records by model, sorted, and the models that have records, keeping the URL and history', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('g-broken')) throw new Error('offline');
      return { ok: !url.includes('g-agent'), status: 200, json: async () => [1] };
    }));
    document.body.innerHTML = '<div id="resource-models"></div><div id="asset-overview"></div><time datetime="2024-03-01T00:00:00Z"></time>';
    history.replaceState({}, '', '?model=Place&full=true');
    const before = history.length;
    await import('../src/asset-list-page');
    window.dispatchEvent(new Event('DOMContentLoaded'));

    const time = document.querySelector('time')!;
    await vi.waitFor(() => expect(time.textContent).toBe(new Date('2024-03-01T00:00:00Z').toLocaleDateString()));
    expect(location.search).toBe('?model=Place&full=true');
    expect(history.length).toBe(before);
    expect([...document.querySelectorAll('#asset-overview h1')].map((h) => h.textContent)).toEqual(['Heritage Asset', 'Place']);
    expect([...document.querySelectorAll('#asset-overview a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Ash Barn', '../asset/?slug=ash-barn&full=true'],
      ['Zed Mill', '../asset/?slug=zed-mill&full=true'],
      ['Abbey', '../asset/?slug=abbey&full=true'],
    ]);
    const models = [...document.querySelectorAll('#resource-models li > *')].map((el) => [el.localName, el.textContent, el.getAttribute('href')]);
    expect(models).toEqual([['a', 'Place', '?model=g-place'], ['span', 'Agent', null], ['span', 'Broken', null]]);
  });

  it('shows the model chooser when the URL names no model', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [1] })));
    document.body.innerHTML = '<div id="resource-models"></div><div id="asset-overview"></div>';
    history.replaceState({}, '', '/asset-list/');
    vi.resetModules();
    await import('../src/asset-list-page');
    window.dispatchEvent(new Event('DOMContentLoaded'));

    await vi.waitFor(() => expect(document.querySelectorAll('#resource-models a')).toHaveLength(3));
    expect([...document.querySelectorAll('#resource-models a')].map((a) => a.getAttribute('href'))).toEqual(['?model=g-place', '?model=g-agent', '?model=g-broken']);
    expect(document.getElementById('asset-overview')!.children).toHaveLength(0);
  });
});
