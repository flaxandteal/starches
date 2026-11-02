import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';
import { addAssetLayers } from '../src/map-controller.js';
import { clusterFeature, type ClusterService } from '../src/features/cluster.js';
import { buildIconConfig } from '../src/icons.js';
import { defaultPaint } from '../src/paint.js';

type Handler = (e: any) => unknown;

function fakeMap(sources: Record<string, unknown> = {}) {
  const layers: { id: string; source: string; filter?: unknown }[] = [];
  const handlers: { type: string; layer?: string; handler: Handler }[] = [];
  const map = {
    layers,
    sources,
    addSource: vi.fn((id: string, spec: unknown) => { sources[id] ??= { spec, setData: vi.fn() }; }),
    addLayer: vi.fn((layer: { id: string; source: string; filter?: unknown }) => { layers.push(layer); }),
    getSource: (id: string) => sources[id],
    on: (type: string, layerOrHandler: string | Handler, handler?: Handler) => {
      if (typeof layerOrHandler === 'string') handlers.push({ type, layer: layerOrHandler, handler: handler! });
      else handlers.push({ type, handler: layerOrHandler });
    },
    fire: (type: string, e: unknown, layer?: string) =>
      Promise.all(handlers.filter((h) => h.type === type && h.layer === layer).map((h) => h.handler(e))),
    easeTo: vi.fn(),
    addImage: vi.fn(),
  };
  return map;
}

const iconConfig = buildIconConfig(undefined, defaultPaint);
const cluster: ClusterService = { radius: 50, maxZoom: 14 };
const draw = (map: ReturnType<typeof fakeMap>, options: { layerOnZoom?: boolean; cluster?: ClusterService } = {}) =>
  addAssetLayers(map as any, iconConfig, defaultPaint, options.layerOnZoom ? { layers: ['assets', 'assets-flat'], minZoom: 10 } : undefined, options.cluster);
const summary = (map: ReturnType<typeof fakeMap>) => map.layers.map(({ id, source, filter }) => [id, source, filter]);

describe('cluster feature', () => {
  it('provides the defaults, or the radius and max zoom from its options', async () => {
    const instance = createSiteInstance();
    await clusterFeature.setup({ instance, options: {} } as any);
    expect(await instance.get('cluster')).toEqual({ radius: 50, maxZoom: 14 });
    const tuned = createSiteInstance();
    await clusterFeature.setup({ instance: tuned, options: { radius: 30, maxZoom: 9 } } as any);
    expect(await tuned.get('cluster')).toEqual({ radius: 30, maxZoom: 9 });
  });
});

describe('asset layers', () => {
  it('without cluster, draws the same layers in the same order from the assets source', () => {
    const plain = fakeMap();
    draw(plain);
    expect(summary(plain)).toEqual([
      ['asset-boundaries', 'assets', ['==', '$type', 'Polygon']],
      ['assets', 'assets', ['==', '$type', 'Point']],
      ['assets-selected-pulse', 'assets-selected', ['==', '$type', 'Point']],
      ['assets-selected', 'assets-selected', ['==', '$type', 'Point']],
    ]);
    const zoomed = fakeMap();
    draw(zoomed, { layerOnZoom: true });
    expect(summary(zoomed)).toEqual([
      ['asset-boundaries', 'assets', ['==', '$type', 'Polygon']],
      ['assets-flat', 'assets', ['==', '$type', 'Point']],
      ['assets', 'assets', ['==', '$type', 'Point']],
      ['assets-selected-pulse', 'assets-selected', ['==', '$type', 'Point']],
      ['assets-selected', 'assets-selected', ['==', '$type', 'Point']],
    ]);
    expect(Object.keys(zoomed.sources)).toEqual(['assets', 'assets-selected']);
  });

  it('draws the pulsing ring under the selected marker, and none under prefers-reduced-motion', () => {
    const moving = fakeMap();
    draw(moving);
    expect(moving.addImage).toHaveBeenCalledWith('assets-selected-pulse', expect.objectContaining({ width: 64, height: 64 }), { pixelRatio: 2 });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    try {
      const still = fakeMap();
      draw(still);
      expect(still.addImage).not.toHaveBeenCalled();
      expect(summary(still).map(([id]) => id)).toEqual(['asset-boundaries', 'assets', 'assets-selected']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('with cluster, keeps boundaries on assets and draws points, circles and counts from the clustered source', () => {
    const map = fakeMap();
    draw(map, { layerOnZoom: true, cluster: { radius: 30, maxZoom: 9 } });
    const unclustered = ['all', ['==', '$type', 'Point'], ['!has', 'point_count']];
    expect(summary(map)).toEqual([
      ['asset-boundaries', 'assets', ['==', '$type', 'Polygon']],
      ['clusters', 'assets-clustered', ['has', 'point_count']],
      ['cluster-count', 'assets-clustered', ['has', 'point_count']],
      ['assets-flat', 'assets-clustered', unclustered],
      ['assets', 'assets-clustered', unclustered],
      ['assets-selected-pulse', 'assets-selected', ['==', '$type', 'Point']],
      ['assets-selected', 'assets-selected', ['==', '$type', 'Point']],
    ]);
    expect(map.addSource).toHaveBeenCalledWith('assets-clustered', expect.objectContaining({ cluster: true, clusterRadius: 30, clusterMaxZoom: 9 }));
  });

  it('copies the points written to assets into the clustered source, leaving the polygons', async () => {
    const point = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { hash: 'a' } };
    const polygon = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, properties: {} };
    const assets = { setData: vi.fn(), getData: async () => ({ type: 'FeatureCollection', features: [polygon, point] }) };
    const map = fakeMap({ assets });
    draw(map, { cluster });
    const clustered = map.sources['assets-clustered'] as { setData: ReturnType<typeof vi.fn> };
    await map.fire('sourcedata', { sourceId: 'assets', sourceDataType: 'metadata' });
    await map.fire('sourcedata', { sourceId: 'assets-clustered', sourceDataType: 'content' });
    expect(clustered.setData).not.toHaveBeenCalled();
    await map.fire('sourcedata', { sourceId: 'assets', sourceDataType: 'content' });
    expect(clustered.setData).toHaveBeenCalledTimes(1);
    expect(clustered.setData).toHaveBeenCalledWith({ type: 'FeatureCollection', features: [point] });
  });

  it('eases to the zoom where a clicked cluster splits', async () => {
    const getClusterExpansionZoom = vi.fn(async () => 7);
    const map = fakeMap({ 'assets-clustered': { getClusterExpansionZoom } });
    draw(map, { cluster });
    const feature = { geometry: { type: 'Point', coordinates: [144.2, -22.5] }, properties: { cluster_id: 42, point_count: 3 } };
    await map.fire('click', { features: [feature] }, 'clusters');
    expect(getClusterExpansionZoom).toHaveBeenCalledWith(42);
    expect(map.easeTo).toHaveBeenCalledWith({ center: [144.2, -22.5], zoom: 7 });
  });
});
