// @vitest-environment jsdom
import { brand } from '@starches/contracts/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/alizarin-loader.js', () => ({ client: {}, RDM: {}, graphManager: {}, staticStore: {}, staticTypes: {}, viewModels: {}, wasmReady: Promise.resolve() }));
const plan = vi.hoisted(() => ({ value: null as Record<string, unknown> | null }));
const manifest = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const load = vi.hoisted(() => vi.fn());
vi.mock('../../core/src/page/index.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadManifest: async () => manifest.value,
  loadPagePlan: async () => plan.value,
  getConfig: async () => ({}),
}));
vi.mock('../../core/src/alizarin.ts', () => ({
  createRecords: () => ({
    init: async () => {},
    load,
    graphManager: { wkrms: new Map([['Place', { graphId: 'g-place', modelName: 'Place' }], ['MaritimeVessel', { graphId: 'g-ship', modelName: 'Vessel' }]]) },
  }),
}));
const debugView = vi.hoisted(() => vi.fn());
vi.mock('../src/debug-view.js', () => ({ renderAssetForDebug: debugView }));
vi.mock('../../templates/src/runtime/index.ts', () => ({ renderPlan: async () => ({ title: [], intro: [], sections: [] }) }));

import { AssetManager, extractImageList, renderPublic, setNavigation } from '../src/store';

// An Alizarin-shaped record: `__has` and node values are async.
function record({ images = [] as unknown[] } = {}) {
  return {
    meta: { resourceinstanceid: 'r1', title: 'Castle', location: [1, 2] as [number, number], geometry: { type: 'Point', coordinates: [1, 2] } },
    asset: {
      __: { wkrm: { graphId: 'g1' }, getNodeObjectsByAlias: () => new Map([['name', {}]]) },
      __has: async (alias: string) => alias === 'images' && images.length > 0,
      images: Promise.resolve(images),
    },
  };
}

function image({ name = 'a.jpg', index = 0, visibility = ['Public'], caption = 'A view', copyright = 'Someone' } = {}) {
  const file = { name, url: `/files/${name}`, previewUrl: undefined, type: 'image/jpeg', _file: { index, alt_text: `Alt ${name}`, type: 'image/jpeg' } };
  const entry: any = [file];
  entry._ = { visibility, captions: { caption }, copyright: { copyright_note: { copyright_note_text: copyright } } };
  return entry;
}

describe('the page store', () => {
  let page: HTMLElement & { record?: any };

  beforeEach(() => {
    document.body.innerHTML = `<${brand.elementPrefix}-asset-page></${brand.elementPrefix}-asset-page>`;
    page = document.body.firstElementChild as HTMLElement & { record?: any };
    plan.value = null;
  });

  it('provides the record, its location and the template map switch to the asset page', async () => {
    plan.value = { map: true };
    await renderPublic(record() as any);
    expect(page.record).toMatchObject({ id: 'r1', graphId: 'g1', title: 'Castle', location: [1, 2], publicView: true, map: true, images: [] });
    expect(page.record.content.sections).toEqual([]);
  });

  it('leaves the map off and the content unset when the build wrote no plan', async () => {
    await renderPublic(record() as any);
    expect(page.record.map).toBe(false);
    expect(page.record.content).toBeUndefined();
  });

  it('adds navigation to the record already provided', async () => {
    await renderPublic(record() as any);
    setNavigation({ trail: { filters: {}, area: false, backHref: '/' } });
    expect(page.record).toMatchObject({ id: 'r1', navigation: { trail: { backHref: '/' } } });
  });

  it('shows only public images with a web order', async () => {
    await renderPublic(record({ images: [image({ name: 'b.jpg', index: 2 }), image({ name: 'hidden.jpg', visibility: ['Private'] }), image({ name: 'a.jpg', index: 1 })] }) as any);
    expect(page.record.images.map((i: { name: string }) => i.name).sort()).toEqual(['a.jpg', 'b.jpg']);
  });
});

describe('extractImageList', () => {
  it('captions an image with its copyright, adding the © mark', async () => {
    const [found] = await extractImageList([image()]);
    expect(found).toEqual({ name: 'a.jpg', previewUrl: '/files/a.jpg', originalUrl: '/files/a.jpg', alt: 'Alt a.jpg', type: 'image/jpeg', caption: 'A view © Someone' });
  });

  it('keeps a © already there and skips an entry with no file', async () => {
    const images = await extractImageList([image({ copyright: '© Them' }), Object.assign([], { _: {} })]);
    expect(images).toHaveLength(1);
    expect(images[0].caption).toBe('A view © Them');
  });

  it('returns nothing for no images', async () => {
    expect(await extractImageList([])).toEqual([]);
  });
});

describe('AssetManager', () => {
  async function loaded(slug: string) {
    history.replaceState(null, '', `/asset/?slug=${slug}`);
    const manager = new AssetManager();
    await manager.initialize();
    load.mockResolvedValue(record());
    await manager.loadAssetFromUrl();
    return manager;
  }

  beforeEach(() => {
    load.mockReset();
    manifest.value = {};
    // MAR slugs are upper case, which the slug check logs.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('loads a slug with a model prefix as that model', async () => {
    manifest.value = { models: { 'g-place': { slugPrefixes: ['PL'] } } };
    await loaded('PL1');
    expect(load).toHaveBeenCalledWith('PL1', 'Place');
  });

  it('without slug prefixes, loads MAR and MAL slugs as maritime vessels and others with no model', async () => {
    await loaded('MAR1');
    await loaded('house');
    expect(load.mock.calls).toEqual([['MAR1', 'MaritimeVessel'], ['house', undefined]]);
  });

  it('names a graph by its model, and loads the full view only when asked', async () => {
    const manager = await loaded('house');
    expect(manager.modelNameResolver()!('g-ship')).toBe('Vessel');
    await manager.render(false);
    expect(debugView).toHaveBeenCalledWith(manager.getAsset());
  });
});
