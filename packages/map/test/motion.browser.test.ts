import { Map as MLMap } from 'maplibre-gl';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addAssetLayers } from '../src/map-controller.js';
import { buildIconConfig } from '../src/icons.js';
import { reducedMotion } from '@starches/components/reduced-motion.js';
import { pulseImage } from '../src/motion.js';
import { defaultPaint } from '../src/paint.js';
import { selectFeature } from '../src/popup.js';

// MapLibre keeps the first media query list it gets, so the stub answers from a flag the tests flip.
let reduce = false;
beforeAll(() => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(prefers-reduced-motion: reduce)' ? ({ get matches() { return reduce; } } as MediaQueryList) : matchMedia(query)
  );
});

let map: MLMap | undefined;
afterEach(() => {
  reduce = false;
  map?.remove();
  map = undefined;
  document.body.replaceChildren();
});

async function mount() {
  const container = document.body.appendChild(document.createElement('div'));
  container.style.cssText = 'width: 400px; height: 300px;';
  map = new MLMap({ container, style: { version: 8, sources: {}, layers: [] }, center: [144, -22], zoom: 5 });
  await map.once('load');
  return map;
}

const frames = (n: number) => new Promise<void>((resolve) => {
  const step = () => (--n <= 0 ? resolve() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

describe('camera moves', () => {
  it('fly without reduced motion', async () => {
    const map = await mount();
    map.flyTo({ center: [150, -30], zoom: 8 });
    expect(reducedMotion()).toBe(false);
    expect(map.isMoving()).toBe(true);
  });

  it('jump under prefers-reduced-motion, with moveend already fired', async () => {
    const map = await mount();
    reduce = true;
    const moveend = vi.fn();
    map.on('moveend', moveend);
    map.flyTo({ center: [150, -30], zoom: 8 });
    expect(reducedMotion()).toBe(true);
    expect(map.isMoving()).toBe(false);
    expect(map.getCenter().toArray()).toEqual([150, -30]);
    expect(map.getZoom()).toBe(8);
    expect(moveend).toHaveBeenCalledTimes(1);
  });
});

describe('selected marker pulse', () => {
  it('draws a ring in the pulse colour and asks for a repaint', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const fake = { triggerRepaint: vi.fn() };
    const image = pulseImage(fake as any, '#09549f');
    image.onAdd!(fake as any, 'pulse');
    expect(image.render!()).toBe(true);
    expect(fake.triggerRepaint).toHaveBeenCalledTimes(1);
    // At the start of a cycle the ring is opaque, with a radius of 30% of 30px.
    const at = (32 * 64 + 32 + 9) * 4;
    expect(Array.from(image.data.slice(at, at + 4))).toEqual([9, 84, 159, 255]);
    now.mockRestore();
  });

  it('repaints the map only while a marker is selected', async () => {
    const map = await mount();
    addAssetLayers(map, buildIconConfig(undefined, defaultPaint), defaultPaint, undefined, undefined);
    await map.once('idle');
    const repaint = vi.spyOn(map, 'triggerRepaint');
    await frames(5);
    expect(repaint).not.toHaveBeenCalled();
    const pulsing = new Promise<void>((resolve) => map.on('render', () => repaint.mock.calls.length > 10 && resolve()));
    selectFeature(map, { type: 'Feature', geometry: { type: 'Point', coordinates: [144, -22] }, properties: {} });
    await pulsing;
  });
});
