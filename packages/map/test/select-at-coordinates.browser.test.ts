import { Map as MLMap, type GeoJSONSource } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SELECTED_SOURCE, selectFeatureAtCoordinates } from '../src/popup.js';

const point = (lng: number, lat: number, hash: string) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [lng, lat] }, properties: { hash } });

let map: MLMap;

beforeEach(async () => {
  const container = document.body.appendChild(document.createElement('div'));
  container.style.cssText = 'width: 400px; height: 300px;';
  const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
  map = new MLMap({
    container,
    style: { version: 8, sources: { assets: { type: 'geojson', data: empty }, [SELECTED_SOURCE]: { type: 'geojson', data: empty } }, layers: [] },
    center: [1, 2],
    zoom: 5,
  });
  await map.once('load');
  await map.getSource<GeoJSONSource>('assets')!.setData({ type: 'FeatureCollection', features: [point(1, 2, 'a'), point(1.5, 2, 'b')] }, true);
});

afterEach(() => {
  map.remove();
  document.body.replaceChildren();
});

describe('selectFeatureAtCoordinates', () => {
  it('returns the nearest marker and puts it in the selected source', async () => {
    const found = await selectFeatureAtCoordinates(map, 1.001, 2.001);
    expect(found?.properties?.hash).toBe('a');
    const selected = await map.getSource<GeoJSONSource>(SELECTED_SOURCE)!.getData() as FeatureCollection;
    expect(selected.features.map((f) => f.properties?.hash)).toEqual(['a']);
  });

  it('returns null far from any marker and leaves the selection alone', async () => {
    expect(await selectFeatureAtCoordinates(map, 10, 10)).toBeNull();
    const selected = await map.getSource<GeoJSONSource>(SELECTED_SOURCE)!.getData() as FeatureCollection;
    expect(selected.features).toHaveLength(0);
  });
});
