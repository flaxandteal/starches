import { brand, type CoreApi } from '@starches/contracts';
import { createSiteInstance } from '@starches/core';
import { provideInstance } from '@starches/components';
import { userEvent } from '@vitest/browser/context';
import type { Map as MLMap } from 'maplibre-gl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import axe from 'axe-core';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MapElement } from '../element/map-element.js';
import '../element/map-element.js';
import type { MapFeatures } from './map-features.js';
import type { Bbox } from '../search/spatial.js';
import './map-features.js';

// vi.waitFor gives up after 1 s, which a loaded machine can exceed.
const waitFor = (check: () => unknown) => vi.waitFor(check, { timeout: 10000 });
const mapTag = `${brand.elementPrefix}-map`;
const listTag = `${brand.elementPrefix}-map-features`;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const style = document.createElement('style');
style.textContent = '.map { width: 400px; height: 300px; }';
document.head.append(style);

const idsOf = (count: number) => Array.from({ length: count }, (_, i) => `r${i}`);

/** A spatial index placing `r<i>` at longitude 144 + i / 100, latitude -22.5. */
function stubIndex(instance: CoreApi) {
  const pointOf = (id: string) => ({ point: [144 + Number(id.slice(1)) / 100, -22.5] as [number, number], category: null });
  const total = 300;
  return {
    pointOf,
    bounds: null,
    getFiltered: async () => null,
    setFiltered: () => {},
    filter: (bbox: Bbox) => instance.emit('bounds', bbox),
    spatial: {
      idsInBounds: (bbox: Bbox) => new Set(idsOf(total).filter((id) => pointOf(id).point[0] >= bbox[0] && pointOf(id).point[0] <= bbox[2])),
      pointOf,
      nearest: async () => undefined,
    },
  };
}

async function mount(maxMapPoints = 1000) {
  const instance = createSiteInstance();
  instance.provide('flatbushManager', stubIndex(instance));
  instance.provide('config', {
    minSearchZoom: 10,
    maxMapPoints,
    map: { basemaps: [{ id: 'blank', label: 'Blank', config: { type: 'raster', tiles: `${location.origin}/no-tiles/{z}/{x}/{y}.png`, attribution: 'None' } }], features: {} },
  });
  const cardGet = vi.fn(async (hash: string) => ({ url: `/records/${hash}`, title: `Place ${hash}`, rawContent: `About ${hash}` }));
  instance.provide('mapHost', {
    searchQuery: async (path: string | null) => path ?? '',
    cards: { get: cardGet },
    outputUrl: async (_key: string, fallback: string) => fallback,
    debugWarn: () => {},
    debugError: () => {},
    geoBounds: async () => undefined,
  });
  instance.provide('selectionPolygon', { current: async () => null, update: async () => {} });
  instance.provide('searchManager', { getPagefindInstance: async () => ({ retriggerSearch() {} }) });

  const wrapper = document.createElement('div');
  wrapper.innerHTML = '<div id="filter-warning"></div>';
  // The list is placed after the map, as the Hugo partial does; the box makes it scroll so only visible cards load.
  const scroller = document.createElement('div');
  scroller.style.cssText = 'height: 300px; overflow: auto;';
  const el = document.createElement(mapTag) as MapElement;
  el.center = [144, -22.5];
  el.zoom = 4;
  const list = document.createElement(listTag) as MapFeatures;
  scroller.append(list);
  document.body.append(wrapper);
  provideInstance(wrapper, instance);
  wrapper.append(el, scroller);
  const map = await instance.get<MLMap>('map');
  return { instance, el, list, map, cardGet };
}

const listRoot = (list: MapFeatures) => list.shadowRoot!.querySelector(`${brand.elementPrefix}-result-list`)!.shadowRoot!;
const items = (list: MapFeatures) => [...listRoot(list).querySelectorAll<HTMLElement>('li[data-id]')];
const countText = (list: MapFeatures) => list.shadowRoot!.querySelector(`${brand.elementPrefix}-result-count`)!.shadowRoot!.textContent!.trim();
const linkOf = (list: MapFeatures, id: string) =>
  listRoot(list).querySelector(`li[data-id="${id}"] ${brand.elementPrefix}-result-card`)?.shadowRoot?.querySelector('a') ?? null;
const emitBounds = (instance: CoreApi, bbox: Bbox) => instance.emit('bounds', bbox);

describe('map features', () => {
  it('reaches the skip link first by keyboard and moves focus to the list', async () => {
    const { el, list, instance } = await mount();
    emitBounds(instance, [144, -23, 144.05, -22]);
    await userEvent.tab();
    const skip = el.querySelector<HTMLAnchorElement>('a.skip-link')!;
    expect(skip.textContent).toBe('Skip the map to the list of places');
    expect(document.activeElement).toBe(skip);
    await userEvent.keyboard('{Enter}');
    expect(list.shadowRoot!.activeElement).toBe(list.shadowRoot!.querySelector('h2'));
    expect(location.hash).toBe('');
  });

  it('adds no skip link when the page has no list', async () => {
    const { el, list } = await mount();
    list.remove();
    el.remove();
    document.body.append(el);
    await el.updateComplete;
    expect(el.querySelector('a.skip-link')).toBeNull();
  });

  it('lists the places in view nearest the centre first and counts them', async () => {
    const { list, instance } = await mount();
    emitBounds(instance, [144, -23, 144.1, -22]);
    await waitFor(() => expect(items(list)).toHaveLength(11));
    expect(items(list)[0].dataset.id).toBe('r5');
    expect(countText(list)).toBe('11 places in this area');
    emitBounds(instance, [144, -23, 144.02, -22]);
    await waitFor(() => expect(items(list)).toHaveLength(3));
    expect(countText(list)).toBe('3 places in this area');
  });

  it('caps the list at maxMapPoints and says it shows the first of them', async () => {
    const { list, instance } = await mount(5);
    emitBounds(instance, [144, -23, 144.1, -22]);
    await waitFor(() => expect(items(list)).toHaveLength(5));
    expect(countText(list)).toBe('First 5 of 11 places in this area');
  });

  it('takes its heading and count wording from attributes', async () => {
    const { list, instance } = await mount();
    list.setAttribute('heading', 'Sites nearby');
    list.setAttribute('label-all', '{shown} sites');
    emitBounds(instance, [144, -23, 144.02, -22]);
    await waitFor(() => expect(countText(list)).toBe('3 sites'));
    expect(list.shadowRoot!.querySelector('h2')!.textContent).toBe('Sites nearby');
  });

  it('loads only the visible cards when 300 places are in view', async () => {
    const { list, instance, cardGet } = await mount();
    emitBounds(instance, [143, -23, 148, -22]);
    await waitFor(() => expect(items(list)).toHaveLength(300));
    await waitFor(() => expect(cardGet).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(cardGet.mock.calls.length).toBeGreaterThan(0);
    expect(cardGet.mock.calls.length).toBeLessThan(60);
  });

  it('selects the entry on Enter without moving focus, then follows the link on a second Enter', async () => {
    const { list, instance, map } = await mount();
    const selected = vi.fn();
    instance.on('select', selected);
    emitBounds(instance, [144, -23, 144.05, -22]);
    await waitFor(() => expect(linkOf(list, 'r2')).not.toBeNull());
    const link = linkOf(list, 'r2')!;
    expect(link.getAttribute('href')).toBe('/records/r2');
    link.focus();
    await userEvent.keyboard('{Enter}');
    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith('r2');
    expect((link.getRootNode() as ShadowRoot).activeElement).toBe(link);
    await waitFor(() => {
      const features = map.querySourceFeatures('assets-selected');
      expect(features.length).toBeGreaterThan(0);
      // Tile coordinates are rounded, and a feature can come back once per tile.
      for (const f of features as any[]) {
        expect(f.geometry.coordinates[0]).toBeCloseTo(144.02, 2);
        expect(f.geometry.coordinates[1]).toBeCloseTo(-22.5, 2);
      }
    });
  });

  it('selects nothing on keys other than Enter', async () => {
    const { list, instance } = await mount();
    const selected = vi.fn();
    instance.on('select', selected);
    emitBounds(instance, [144, -23, 144.05, -22]);
    await waitFor(() => expect(linkOf(list, 'r2')).not.toBeNull());
    linkOf(list, 'r2')!.focus();
    await userEvent.keyboard(' ');
    expect(selected).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(selected).toHaveBeenCalledWith('r2');
  });

  it('has no axe violations on the map region with the list', async () => {
    // Cards fade in as they load; axe must not measure one mid-fade, and motion is not under test here.
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      query.includes('prefers-reduced-motion') ? ({ matches: true } as MediaQueryList) : matchMedia(query)
    );
    const { el, list, instance } = await mount();
    emitBounds(instance, [144, -23, 144.05, -22]);
    await waitFor(() => expect(linkOf(list, 'r2')).not.toBeNull());
    expect(document.getAnimations()).toHaveLength(0);
    const { violations } = await axe.run(el.parentElement as Element, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
    });
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});
