import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';

const controls = vi.hoisted(() => ({ geolocate: [] as unknown[] }));
vi.mock('maplibre-gl', () => ({
  GeolocateControl: class { constructor(public options: unknown) { controls.geolocate.push(options); } }
}));
vi.stubGlobal('document', { createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }), createTextNode: () => ({}) });

import { basemapSwitcherFeature } from '../src/features/basemap-switcher.js';
import { geolocateFeature } from '../src/features/geolocate.js';
import { layerOnZoomFeature } from '../src/features/layer-on-zoom.js';
import { overlayTogglesFeature } from '../src/features/overlay-toggles.js';

function start(feature: { setup(ctx: any): any }, { options = {}, overlays = [] as unknown[] } = {}) {
  const instance = createSiteInstance();
  instance.provide('config', { minSearchZoom: 4.75 });
  instance.provide('mapLoad', {
    config: { basemaps: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], defaultBasemap: 'b', overlays },
    basemapResults: [],
    overlayLayers: new Map([['o', 'o-layer']])
  });
  const map = { addControl: vi.fn(), removeControl: vi.fn() };
  const run = async () => ({ map, instance, teardown: (await feature.setup({ map, instance, options, spatial: {}, addButton: vi.fn() })) as (() => void) | undefined });
  return run();
}

describe('geolocate', () => {
  it('adds the control with maxZoom one past minSearchZoom and removes it on teardown', async () => {
    const { map, teardown } = await start(geolocateFeature);
    expect(map.addControl).toHaveBeenCalledTimes(1);
    expect(controls.geolocate.at(-1)).toMatchObject({ fitBoundsOptions: { maxZoom: 5.75 }, trackUserLocation: true });
    teardown!();
    expect(map.removeControl).toHaveBeenCalledWith(map.addControl.mock.calls[0][0]);
  });

  it('takes maxZoom from its options', async () => {
    await start(geolocateFeature, { options: { maxZoom: 9 } });
    expect(controls.geolocate.at(-1)).toMatchObject({ fitBoundsOptions: { maxZoom: 9 } });
  });
});

describe('basemapSwitcher', () => {
  it('adds a top-left control listing the basemaps with the default selected, and removes it on teardown', async () => {
    const { map, teardown } = await start(basemapSwitcherFeature);
    const [control, position] = map.addControl.mock.calls[0];
    expect(position).toBe('top-left');
    expect(control._basemaps).toEqual([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]);
    expect(control._currentBasemap).toBe('b');
    teardown!();
    expect(map.removeControl).toHaveBeenCalledWith(control);
  });
});

describe('overlayToggles', () => {
  it('adds nothing without overlays', async () => {
    const { map, teardown } = await start(overlayTogglesFeature);
    expect(map.addControl).not.toHaveBeenCalled();
    expect(teardown).toBeUndefined();
  });

  it('adds a top-left control with each overlay mapped to its layer, and removes it on teardown', async () => {
    const { map, teardown } = await start(overlayTogglesFeature, { overlays: [{ id: 'o', label: 'O', visible: true }] });
    const [control, position] = map.addControl.mock.calls[0];
    expect(position).toBe('top-left');
    expect(control._layers).toEqual([{ id: 'o', layerId: 'o-layer', label: 'O', visible: true }]);
    teardown!();
    expect(map.removeControl).toHaveBeenCalledWith(control);
  });
});

describe('layerOnZoom', () => {
  it('provides the layer names and the zoom where they switch', async () => {
    const { instance } = await start(layerOnZoomFeature);
    expect(await instance.get('layerOnZoom')).toEqual({ layers: ['assets', 'assets-flat'], minZoom: 4.75 });
  });
});
