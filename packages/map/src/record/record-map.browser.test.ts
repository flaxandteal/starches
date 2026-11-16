import { brand } from '@starches/contracts';
import { createSiteInstance, siteInstance } from '@starches/core';
import { provideInstance, type AssetRecord } from '@starches/components';
import { AssetPage } from '@starches/components/asset-page';
void AssetPage; // registers the element
import { afterEach, describe, expect, it, vi } from 'vitest';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { RecordMap } from './record-map.js';
import './record-map.js';

const style = document.createElement('style');
style.textContent = '#map { width: 400px; height: 300px; }';
document.head.append(style);

// No network: a blank style with the vector source the 3D buildings layer reads.
const blankStyle = `data:application/json,${encodeURIComponent(JSON.stringify({
  version: 8,
  sources: { openmaptiles: { type: 'vector', tiles: [`${location.origin}/no-tiles/{z}/{x}/{y}.pbf`] } },
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eee' } }],
}))}`;

afterEach(() => document.body.replaceChildren());

const record = (over: Partial<AssetRecord> = {}): AssetRecord => ({
  id: 'r1',
  graphId: 'g1',
  title: 'Castle',
  publicView: true,
  nodes: new Map(),
  images: [],
  location: [-5.93, 54.6],
  geometry: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-5.94, 54.59], [-5.92, 54.59], [-5.92, 54.61], [-5.94, 54.59]]] } }] },
  map: true,
  ...over,
});

async function mount(first: AssetRecord, mapConfig: Record<string, unknown> = { record: { style: blankStyle, zoom: 12, pitch: 10 } }) {
  const instance = createSiteInstance();
  instance.provide('config', { map: mapConfig });
  const page = document.createElement(`${brand.elementPrefix}-asset-page`) as HTMLElement & { record?: AssetRecord };
  provideInstance(page, instance);
  page.innerHTML = `<${brand.elementPrefix}-record-map id="map"></${brand.elementPrefix}-record-map>`;
  document.body.append(page);
  page.record = first;
  const el = page.querySelector(`${brand.elementPrefix}-record-map`) as RecordMap;
  await el.updateComplete;
  return { page, el };
}

describe('<record-map>', () => {
  it('draws the record from map.record config, with its shape and marker', async () => {
    const { el } = await mount(record());
    expect(el.hidden).toBe(false);
    await vi.waitFor(() => expect(el.controller.map?.getLayer('assets-marker')).toBeDefined(), { timeout: 20000 });
    const map = el.controller.map!;
    expect(map.getZoom()).toBe(12);
    expect(map.getPitch()).toBe(10);
    expect(map.getCenter().toArray()).toEqual([-5.93, 54.6]);
    expect(map.getLayer('asset-boundaries')).toBeDefined();
  });

  it('keeps the map when navigation replaces the record object, and removes it when the element leaves', async () => {
    const { page, el } = await mount(record());
    await vi.waitFor(() => expect(el.controller.map).toBeDefined());
    const map = el.controller.map;
    page.record = { ...record(), navigation: { trail: { filters: {}, area: false, backHref: '/' } } };
    await el.updateComplete;
    expect(el.controller.map).toBe(map);
    el.remove();
    expect(el.controller.map).toBeUndefined();
  });

  it('uses the default look where the config sets none', async () => {
    const { el } = await mount(record(), {});
    await vi.waitFor(() => expect(el.controller.map).toBeDefined());
    expect(el.controller.map!.getZoom()).toBe(16);
    expect(el.controller.map!.getPitch()).toBe(20);
  });

  it('appears when the asset page moves on to a record with a location', async () => {
    const { page, el } = await mount(record({ location: null }));
    expect(el.hidden).toBe(true);
    page.record = record({ id: 'r2' });
    await el.updateComplete;
    expect(el.hidden).toBe(false);
    await vi.waitFor(() => expect(el.controller.map?.getCenter().toArray()).toEqual([-5.93, 54.6]), { timeout: 20000 });
  });

  it('opens geometry previews in the dialog, in the record map\'s style', async () => {
    const { el } = await mount(record());
    await vi.waitFor(() => expect(el.controller.map).toBeDefined());
    document.body.insertAdjacentHTML('beforeend', '<dialog id="geojson-dialog"><button id="geojson-dialog__close">Close</button><div id="geojson-dialog__map"></div></dialog>');
    const getStyle = vi.spyOn(el.controller.map!, 'getStyle');
    const preview = await siteInstance().get<(geojson: object) => void>('geojsonPreview');
    preview({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-5.93, 54.6] } });
    expect(document.querySelector<HTMLDialogElement>('#geojson-dialog')!.open).toBe(true);
    await vi.waitFor(() => expect(getStyle).toHaveBeenCalled());
  });

  it.each([
    ['the template leaves the map off', { map: false }],
    ['the record has no location', { location: null }],
  ])('is hidden, with no map, when %s', async (_, over) => {
    const { el } = await mount(record(over));
    expect(el.hidden).toBe(true);
    expect(el.querySelector('.record-map')).toBeNull();
    expect(el.controller.map).toBeUndefined();
  });
});
