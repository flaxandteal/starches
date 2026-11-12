import { afterEach, describe, expect, it, vi } from 'vitest';
import 'maplibre-gl/dist/maplibre-gl.css';
import { computeGeojsonBbox, showGeojsonModal } from '../src/geojson-preview.js';

afterEach(() => document.body.replaceChildren());

const square = { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 3], [0, 0]]] };
const point = { type: 'Point', coordinates: [-1, 5] };

describe('computeGeojsonBbox', () => {
  it('bounds every feature of a collection, and a lone feature', () => {
    expect(computeGeojsonBbox({ type: 'FeatureCollection', features: [{ geometry: square }, { geometry: point }] })).toEqual([-1, 0, 2, 5]);
    expect(computeGeojsonBbox({ type: 'Feature', geometry: square })).toEqual([0, 0, 2, 3]);
  });

  it('is infinite for a bare geometry, as the dialog then keeps the world view', () => {
    expect(computeGeojsonBbox(square)[0]).toBe(Infinity);
  });
});

describe('showGeojsonModal', () => {
  it('opens the dialog on a map of the geometry, and removes the map when it closes', async () => {
    document.body.innerHTML = [
      '<dialog id="geojson-dialog"><button id="geojson-dialog__close">Close</button>',
      '<div id="geojson-dialog__map" style="width: 300px; height: 200px"></div></dialog>',
    ].join('');
    const style = `data:application/json,${encodeURIComponent(JSON.stringify({ version: 8, sources: {}, layers: [] }))}`;
    const source = { getStyle: () => JSON.parse(decodeURIComponent(style.split(',')[1])) };
    showGeojsonModal({ type: 'Feature', properties: {}, geometry: square }, source as never);
    const dialog = document.getElementById('geojson-dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    const container = document.getElementById('geojson-dialog__map')!;
    await vi.waitFor(() => expect(container.querySelector('canvas')).not.toBeNull(), { timeout: 20000 });
    document.getElementById('geojson-dialog__close')!.click();
    expect(dialog.open).toBe(false);
    // The dialog fires `close` as a task, after `close()` returns.
    await vi.waitFor(() => expect(container.querySelector('canvas')).toBeNull());
  });
});
