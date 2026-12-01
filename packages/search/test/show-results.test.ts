// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { getSiteInstance } from '@starches/core/page';
import { SearchManager } from '../src/search';

vi.mock('/packages/pagefind/src/page/pagefind.ts', () => ({ loadPagefind: vi.fn(), mountSearchUi: vi.fn() }));

const pending = vi.hoisted(() => new Map<string, (card: unknown) => void>());
vi.mock('@starches/pagefind/page', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  cards: { get: (id: string) => new Promise((resolve) => pending.set(id, resolve)) },
  makeSearchQuery: async (path: string) => path,
  getSelectionPolygon: async () => null,
  updateSearchParams: async () => {},
}));

const card = (slug: string) => ({ slug, location: '[1, 2]', url: `/asset/?slug=${slug}` });
const slugs = (fg: GeoJSON.FeatureCollection) => fg.features.map((f) => f.properties?.slug);

describe('showResults', () => {
  it('draws only the newer search when an older one finishes during it', async () => {
    const drawn: string[][] = [];
    const instance = getSiteInstance();
    instance.provide('config', { maxMapPoints: 300 });
    instance.provide('flatbushManager', undefined);
    instance.provide('map', {
      getSource: () => ({ setData: (fg: GeoJSON.FeatureCollection) => drawn.push(slugs(fg)) }),
      getLayer: () => undefined,
      fire: () => {},
    });
    const manager = new SearchManager();

    const older = manager.showResults({ results: [{ id: 'x' }], covered: false });
    const newer = manager.showResults({ results: [{ id: 'y' }], covered: false });
    await vi.waitFor(() => expect([...pending.keys()]).toEqual(['x', 'y']));
    pending.get('x')!(card('x'));
    await older;
    pending.get('y')!(card('y'));
    await newer;

    expect(drawn).toEqual([['y']]);
    expect(slugs(manager.fg)).toEqual(['y']);
  });
});
