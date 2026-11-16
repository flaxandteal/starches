import { brand } from '@starches/contracts';
import { createSiteInstance } from '@starches/core';
import { provideInstance } from '@starches/components';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MapElement } from '../element/map-element.js';
import '../element/map-element.js';
import { expandCluster } from './cluster.js';

const waitFor = (check: () => unknown) => vi.waitFor(check, { timeout: 10000 });

afterEach(() => document.body.replaceChildren());

const style = document.createElement('style');
style.textContent = '.map { width: 400px; height: 300px; }';
document.head.append(style);

/** A map on a raster basemap, which gives the style no glyphs, with the cluster feature on. */
async function mount() {
  const instance = createSiteInstance();
  instance.provide('flatbushManager', { pointOf: () => undefined, getFiltered: async () => null, setFiltered: () => {}, filter: () => {} });
  instance.provide('selectionPolygon', { current: async () => null, update: async () => {} });
  instance.provide('searchManager', { getPagefindInstance: async () => ({ retriggerSearch() {} }) });
  instance.provide('config', {
    minSearchZoom: 10,
    map: { basemaps: [{ id: 'blank', label: 'Blank', config: { type: 'raster', tiles: `${location.origin}/no-tiles/{z}/{x}/{y}.png`, attribution: 'None' } }], features: { cluster: {} } },
  });
  instance.provide('mapHost', {
    searchQuery: async (path: string | null) => path ?? '',
    cards: { get: async () => ({}) },
    outputUrl: async (_key: string, fallback: string) => fallback,
    debugWarn: () => {},
    debugError: () => {},
    geoBounds: async () => undefined,
  });
  const wrapper = document.createElement('div');
  wrapper.innerHTML = '<div id="filter-warning"></div>';
  const el = document.createElement(`${brand.elementPrefix}-map`) as MapElement;
  el.center = [144, -22.5];
  el.zoom = 4;
  document.body.append(wrapper);
  provideInstance(wrapper, instance);
  wrapper.append(el);
  return instance.get<MLMap>('map');
}

const point = (lng: number, hash: string) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [lng, -22.5] }, properties: { hash } });
const square = { type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: [[[143, -24], [145, -24], [145, -21], [143, -21], [143, -24]]] }, properties: {} };

describe('cluster', () => {
  it('draws nearby points as one counted circle, keeps the boundary, and zooms in on a cluster', async () => {
    const map = await mount();
    map.getSource<GeoJSONSource>('assets')!.setData({ type: 'FeatureCollection', features: [square, point(144, 'a'), point(144.01, 'b'), point(144.02, 'c')] });

    await waitFor(() => expect(map.queryRenderedFeatures({ layers: ['clusters'] })).toHaveLength(1));
    const [cluster] = map.queryRenderedFeatures({ layers: ['clusters'] });
    expect(cluster.properties.point_count).toBe(3);
    expect(map.queryRenderedFeatures({ layers: ['asset-boundaries'] }).length).toBeGreaterThan(0);
    await waitFor(() => expect(map.hasImage('cluster-count-3')).toBe(true));

    await expandCluster(map, cluster);
    await waitFor(() => expect(map.isMoving()).toBe(false));
    expect(map.getZoom()).toBeGreaterThan(4);
    // The expansion zoom splits the cluster into its children, one of which may still be a smaller cluster.
    await waitFor(() => expect(map.querySourceFeatures('assets-clustered').some((f) => f.properties.hash)).toBe(true));
    await waitFor(() => expect(map.queryRenderedFeatures({ layers: ['clusters'] }).every((f) => f.properties.point_count < 3)).toBe(true));
  });
});
