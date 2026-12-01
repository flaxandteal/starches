import { brand, type CoreApi } from '@starches/contracts';
import { createSiteInstance, siteInstance } from '@starches/core';
import { provideInstance } from '@starches/components';
import { MapPopup } from '@starches/components/map-popup';
void MapPopup; // registers the element
import { userEvent } from '@vitest/browser/context';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import axe from 'axe-core';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MapElement } from './map-element.js';
import './map-element.js';
import { buildMarkers } from '../layers/markers.js';
import { mapRegistry } from '../features/registry.js';
import '../../test/fixtures/plugin-site/map/centre-marker.js';

const tag = `${brand.elementPrefix}-map`;

afterEach(() => {
  document.body.replaceChildren();
  // A spatial index load that settles after the test ended still toggles this page element.
  document.body.insertAdjacentHTML('beforeend', '<div id="filter-warning"></div>');
});

const style = document.createElement('style');
style.textContent = '.map { width: 400px; height: 300px; }';
document.head.append(style);

interface Setup {
  features?: Record<string, Record<string, unknown>>;
  fb?: unknown;
  register?(instance: CoreApi): void;
  instance?: CoreApi;
  options?: Record<string, unknown>;
  attributes?: Record<string, string>;
  geoBounds?: [number, number, number, number];
}

async function mount({ features = {}, fb, register, instance = createSiteInstance(), options, attributes = {}, geoBounds }: Setup = {}) {
  register?.(instance);
  // Provided first, so the element's own index load (which 404s here) is ignored.
  instance.provide('flatbushManager', fb);
  instance.provide('config', {
    minSearchZoom: 10,
    map: {
      basemaps: [{ id: 'blank', label: 'Blank', config: { type: 'raster', tiles: `${location.origin}/no-tiles/{z}/{x}/{y}.png`, attribution: 'None' } }],
      features,
      options,
    },
  });
  instance.provide('mapHost', {
    searchQuery: async (path: string | null) => path ?? '',
    cards: { get: async () => ({ url: '' }) },
    outputUrl: async (_key: string, fallback: string) => fallback,
    debugWarn: () => {},
    debugError: () => {},
    geoBounds: async () => geoBounds,
  });
  instance.provide('selectionPolygon', { current: async () => null, update: async () => {} });
  instance.provide('searchManager', { retriggerSearch: async () => {} });

  const wrapper = document.createElement('div');
  // The spatial index load toggles this page element.
  wrapper.innerHTML = '<div id="filter-warning"></div>';
  document.body.append(wrapper);
  provideInstance(wrapper, instance);
  const el = document.createElement(tag) as MapElement;
  el.center = [144, -22.5];
  el.zoom = 4;
  el.toolbarLabel = 'Map tools';
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  wrapper.append(el);
  const map = await instance.get<MLMap>('map');
  return { instance, el, map };
}

const toolbar = (el: Element) => el.querySelector<HTMLElement>('[role="toolbar"]')!;
const buttons = (el: Element) => [...toolbar(el).querySelectorAll('button')];
async function axeViolations(el: Element | axe.ContextObject): Promise<string[]> {
  const { violations } = await axe.run(el as axe.ElementContext, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}
const once = (map: MLMap, event: string) => new Promise((resolve) => map.once(event, resolve));

describe('map element', () => {
  it('shows a marker for each result the spatial index places', async () => {
    const { map } = await mount();
    const located: Record<string, { point: [number, number]; category: null }> = {
      a: { point: [144, -22.5], category: null },
      b: { point: [145, -23], category: null },
    };
    const fb = { pointOf: (id: string) => located[id] };
    const fg = await buildMarkers({ type: 'FeatureCollection', features: [] }, [{ id: 'a' }, { id: 'b' }], fb as any, 300, { get: async () => ({}) }, async (p) => p, () => {});
    const hashes = () => new Set(map.querySourceFeatures('assets').map((f) => f.properties.hash));
    // Waits on this source alone: waiting for the whole map to go idle hung under full-suite load.
    const placed = new Promise<void>((resolve) => map.on('sourcedata', (e) => e.sourceId === 'assets' && hashes().size === 2 && resolve()));
    map.getSource<GeoJSONSource>('assets')!.setData(fg);
    await placed;
    expect(hashes()).toEqual(new Set(['a', 'b']));
  });

  it('limits the spatial index to the map bounds when the zoom ends', async () => {
    const filter = vi.fn();
    const { map } = await mount({ fb: { getFiltered: async () => null, setFiltered: () => {}, filter, spatial: null } });
    const ended = once(map, 'zoomend');
    map.jumpTo({ zoom: 6 });
    await ended;
    await vi.waitFor(() => expect(filter).toHaveBeenCalled());
    const bounds = map.getBounds();
    expect(filter).toHaveBeenLastCalledWith([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
  });

  it('moves without error on a page with no search', async () => {
    const rejections: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent) => {
      rejections.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onRejection);
    try {
      const filter = vi.fn();
      const { map } = await mount({
        fb: { getFiltered: async () => null, setFiltered: () => {}, filter, spatial: null },
        register: (instance) => instance.provide('searchManager', undefined),
      });
      const ended = once(map, 'zoomend');
      map.jumpTo({ zoom: 6 });
      await ended;
      await vi.waitFor(() => expect(filter).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(rejections).toEqual([]);
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
  });

  it('pans with the arrow keys on the focused canvas', async () => {
    const { map } = await mount();
    const before = map.getCenter().lng;
    map.getCanvas().focus();
    const moved = once(map, 'moveend');
    await userEvent.keyboard('{ArrowRight}');
    await moved;
    expect(map.getCenter().lng).toBeGreaterThan(before);
  });

  it('draws one named toolbar whose buttons the arrow keys move between', async () => {
    const { el } = await mount();
    const bar = toolbar(el);
    expect(bar.getAttribute('aria-label')).toBe('Map tools');
    const all = buttons(el);
    expect(all.map((b) => b.getAttribute('aria-label') ?? b.title)).toEqual(['Zoom in', 'Zoom out', 'Drag to rotate map, click to reset north', 'Reset view']);
    expect(all.filter((b) => b.tabIndex === 0)).toEqual([all[0]]);
    all[0].focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(all[1]);
    expect(all[1].tabIndex).toBe(0);
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(document.activeElement).toBe(all[all.length - 1]);
  });

  it('takes its zoom and toolbar name from attributes', async () => {
    const { el, map } = await mount({ attributes: { zoom: '6', 'toolbar-label': 'Werkzeuge' } });
    expect(el.zoom).toBe(6);
    expect(map.getZoom()).toBe(6);
    expect(toolbar(el).getAttribute('aria-label')).toBe('Werkzeuge');
  });

  it('runs a listed feature, puts its button in the toolbar and tears both down with the map', async () => {
    let torn = 0;
    const register = (instance: CoreApi) => mapRegistry(instance).extend('map-feature', {
      name: 'probe',
      setup({ addButton }) {
        addButton({ label: 'Probe', icon: 'probe-icon', pressed: false, onClick() {} });
        return () => { torn++; };
      },
    });
    const { el } = await mount({ features: { probe: {} }, register });
    await vi.waitFor(() => expect(buttons(el).map((b) => b.getAttribute('aria-label'))).toContain('Probe'));
    const probe = buttons(el).find((b) => b.getAttribute('aria-label') === 'Probe')!;
    expect(probe.getAttribute('aria-pressed')).toBe('false');
    expect(probe.tabIndex).toBe(-1);
    el.remove();
    expect(torn).toBe(1);
    expect(el.querySelector('canvas')).toBeNull();
  });

  it('runs no feature that map.features leaves out', async () => {
    const register = (instance: CoreApi) => mapRegistry(instance).extend('map-feature', {
      name: 'draw',
      setup({ addButton }) { addButton({ label: 'Draw selection polygon', icon: 'draw', onClick() {} }); },
    });
    const { el } = await mount({ features: {}, register });
    expect(buttons(el)).toHaveLength(4);
    expect(buttons(el).map((b) => b.getAttribute('aria-label'))).not.toContain('Draw selection polygon');
  });

  it('runs the site plugin from the site instance when map.features lists it, and its button hides its layer', async () => {
    const { el, map } = await mount({ instance: siteInstance(), features: { centreMarker: { color: '#0000ff' } } });
    await vi.waitFor(() => expect(buttons(el).map((b) => b.getAttribute('aria-label'))).toContain('Show start point'));
    expect(map.getPaintProperty('centre-marker', 'circle-color')).toBe('#0000ff');
    const button = buttons(el).find((b) => b.getAttribute('aria-label') === 'Show start point')!;
    button.click();
    expect(map.getLayoutProperty('centre-marker', 'visibility')).toBe('none');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('runs no site plugin that map.features leaves out', async () => {
    const plugins = mapRegistry(siteInstance()).extensions('map-feature');
    expect(plugins.map((feature) => feature.name)).toContain('centreMarker');
    const register = (instance: CoreApi) => plugins.forEach((feature) => mapRegistry(instance).extend('map-feature', feature));
    const { el, map } = await mount({ features: {}, register });
    expect(buttons(el)).toHaveLength(4);
    expect(map.getLayer('centre-marker')).toBeUndefined();
  });

  it('keeps the map working when a feature throws in setup', async () => {
    const register = (instance: CoreApi) => {
      mapRegistry(instance).extend('map-feature', { name: 'broken', setup() { throw new Error('no data'); } });
      mapRegistry(instance).extend('map-feature', {
        name: 'probe',
        setup({ addButton }) { addButton({ label: 'Probe', icon: 'probe-icon', onClick() {} }); },
      });
    };
    const { el, map } = await mount({ features: { broken: {}, probe: {} }, register });
    await vi.waitFor(() => expect(buttons(el).map((b) => b.getAttribute('aria-label'))).toContain('Probe'));
    expect(map.getSource('assets')).toBeDefined();
  });

  it('loads its layers when the URL bounds cannot be fitted', async () => {
    const { map } = await mount({ geoBounds: [0, 100, 1, 200] });
    expect(map.getSource('assets')).toBeDefined();
  });

  it('passes map.options to MapLibre over the defaults', async () => {
    const { map } = await mount({ options: { maxZoom: 9, fadeDuration: 300 } });
    expect(map.getMaxZoom()).toBe(9);
    expect((map as any)._fadeDuration).toBe(300);
  });

  it('moves focus into a popup and Escape puts it back on the opener', async () => {
    const { el } = await mount();
    const opener = document.createElement('button');
    opener.textContent = 'View on map';
    document.body.append(opener);
    opener.focus();
    // @ts-expect-error No showFeaturePopup on window
    await window.showFeaturePopup({ type: 'Feature', geometry: { type: 'Point', coordinates: [144, -22.5] }, properties: { title: 'Sample place', url: '/sample/' } });
    const popup = el.querySelector<HTMLElement>('.maplibregl-popup')!;
    await vi.waitFor(() => expect(popup.querySelector(`${brand.elementPrefix}-map-popup`)!.shadowRoot!.textContent).toContain('Sample place'));
    expect(popup.contains(document.activeElement)).toBe(true);
    // MapLibre's close button is sized by the page stylesheet (map.css), which this test does not load.
    expect(await axeViolations({ include: [popup], exclude: ['.maplibregl-popup-close-button'] })).toEqual([]);
    await userEvent.keyboard('{Escape}');
    expect(el.querySelector('.maplibregl-popup')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('clears the selection when the popup of the selected record closes, and only then', async () => {
    const { el, instance } = await mount();
    const selected = vi.fn();
    instance.on('select', selected);
    const open = async (hash: string) => {
      // @ts-expect-error No showFeaturePopup on window
      await window.showFeaturePopup({ type: 'Feature', geometry: { type: 'Point', coordinates: [144, -22.5] }, properties: { title: hash, url: '/', hash } });
    };
    const closeAll = () => el.querySelectorAll<HTMLElement>('.maplibregl-popup-close-button').forEach((button) => button.click());

    instance.emit('select', 'h1');
    await open('h1');
    instance.emit('select', 'h2');
    closeAll();
    expect(selected.mock.calls).toEqual([['h1'], ['h2']]);

    await open('h2');
    closeAll();
    expect(selected.mock.calls).toEqual([['h1'], ['h2'], [null]]);
  });

  it('has no axe violations', async () => {
    const { el } = await mount();
    expect(await axeViolations(el)).toEqual([]);
  });

  it('removes the map when disconnected', async () => {
    const { el } = await mount();
    expect(el.querySelector('.maplibregl-canvas')).not.toBeNull();
    el.remove();
    expect(el.querySelector('.maplibregl-canvas')).toBeNull();
    expect(el.controller.map).toBeUndefined();
  });
});
