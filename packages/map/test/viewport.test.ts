import { describe, expect, it, vi } from 'vitest';
import { clipToPolygon, createViewport } from '../src/viewport.js';
import type { Spatial } from '../src/spatial.js';

function setup() {
  const spatial = {
    idsInBounds: vi.fn(() => new Set(['a', 'b'])),
    inBounds: vi.fn(async () => [{ hash: 'a', geometry: {}, properties: {} }]),
  } as unknown as Spatial;
  const emit = vi.fn();
  return { spatial, emit, viewport: createViewport(spatial, emit) };
}

describe('viewport states', () => {
  it('starts unlimited', async () => {
    const { viewport } = setup();
    expect(viewport.ids()).toBeNull();
    expect(viewport.bounds).toBeNull();
    expect(await viewport.records()).toBeNull();
  });

  it('setBounds holds the index hashes and the bounds, and emits once', () => {
    const { viewport, emit } = setup();
    viewport.setBounds([0, 0, 1, 1]);
    expect(viewport.ids()).toEqual(new Set(['a', 'b']));
    expect(viewport.bounds).toEqual([0, 0, 1, 1]);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('bounds', [0, 0, 1, 1]);
  });

  it('disable gives false and drops the bounds', () => {
    const { viewport } = setup();
    viewport.setBounds([0, 0, 1, 1]);
    viewport.disable();
    expect(viewport.ids()).toBe(false);
    expect(viewport.bounds).toBeNull();
  });

  it('clear gives null and drops the bounds', () => {
    const { viewport } = setup();
    viewport.setBounds([0, 0, 1, 1]);
    viewport.clear();
    expect(viewport.ids()).toBeNull();
    expect(viewport.bounds).toBeNull();
  });

  it('setEmpty gives an empty set, keeps the bounds and yields no records', async () => {
    const { viewport, spatial } = setup();
    viewport.setBounds([0, 0, 1, 1]);
    viewport.setEmpty();
    expect(viewport.ids()).toEqual(new Set());
    expect(viewport.bounds).toEqual([0, 0, 1, 1]);
    expect(await viewport.records()).toEqual([]);
    expect(spatial.inBounds).not.toHaveBeenCalled();
  });
});

describe('viewport records', () => {
  it('reads the provider once per bounds and again after a change', async () => {
    const { viewport, spatial } = setup();
    viewport.setBounds([0, 0, 1, 1]);
    const first = await viewport.records();
    expect(first).toHaveLength(1);
    expect(await viewport.records()).toBe(first);
    expect(spatial.inBounds).toHaveBeenCalledTimes(1);
    viewport.setBounds([0, 0, 2, 2]);
    await viewport.records();
    expect(spatial.inBounds).toHaveBeenCalledTimes(2);
    expect(spatial.inBounds).toHaveBeenLastCalledWith([0, 0, 2, 2], undefined);
  });

  it('is null again once cleared', async () => {
    const { viewport } = setup();
    viewport.setBounds([0, 0, 1, 1]);
    await viewport.records();
    viewport.clear();
    expect(await viewport.records()).toBeNull();
  });
});

describe('clipToPolygon', () => {
  const map: [number, number, number, number] = [0, 0, 10, 10];
  const square = (x0: number, y0: number, x1: number, y1: number) => ({
    coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]],
  });

  it('returns the map bbox with no polygon', () => {
    expect(clipToPolygon(map, null)).toEqual(map);
  });
  it('returns the polygon bbox when it is inside the map', () => {
    expect(clipToPolygon(map, square(2, 3, 4, 5))).toEqual([2, 3, 4, 5]);
  });
  it('cuts to the overlap when partial', () => {
    expect(clipToPolygon(map, square(8, 8, 15, 15))).toEqual([8, 8, 10, 10]);
  });
  it('is empty when disjoint', () => {
    expect(clipToPolygon(map, square(20, 20, 30, 30))).toBe('empty');
  });
});
