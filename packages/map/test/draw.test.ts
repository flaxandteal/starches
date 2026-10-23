import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';

const drawCalls = vi.hoisted(() => ({ added: [] as unknown[], deleteAll: 0, modes: [] as string[], features: [] as any[] }));

vi.mock('@mapbox/mapbox-gl-draw', () => ({
  default: class {
    static constants = { classes: {} as Record<string, string> };
    add(feature: unknown) { drawCalls.added.push(feature); }
    deleteAll() { drawCalls.deleteAll++; drawCalls.features = []; }
    changeMode(mode: string) { drawCalls.modes.push(mode); }
    getAll() { return { features: drawCalls.features }; }
  }
}));

// The node environment lets the mock stand in for the site-provided library, which is not installed here
vi.stubGlobal('document', { documentElement: {} });
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));

import { drawFeature } from '../src/draw.js';

const square = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } as const;

async function start(existing: unknown = null) {
  drawCalls.added = [];
  drawCalls.deleteAll = 0;
  drawCalls.modes = [];
  drawCalls.features = [];
  const instance = createSiteInstance();
  const update = vi.fn(async () => {});
  instance.provide('selectionPolygon', { current: async () => existing, update });

  const handlers = new Map<string, (e?: any) => void>();
  const canvas = { style: { cursor: '' } };
  const map = {
    on: (name: string, fn: () => void) => handlers.set(name, fn),
    off: (name: string) => handlers.delete(name),
    addControl: vi.fn(),
    removeControl: vi.fn(),
    getCanvas: () => canvas,
    getContainer: () => ({})
  };
  const buttons: { label: string; icon: string; click(): void; setPressed: ReturnType<typeof vi.fn> }[] = [];
  const addButton = (b: { label: string; icon: string; onClick(): void }) => {
    const setPressed = vi.fn();
    buttons.push({ label: b.label, icon: b.icon, click: b.onClick, setPressed });
    return { setPressed };
  };
  const teardown = (await drawFeature.setup({ map: map as any, spatial: {} as any, instance, options: {}, addButton })) as () => void;
  return { instance, update, handlers, map, buttons, teardown, canvas };
}

describe('drawFeature', () => {
  it('adds the draw and clear buttons with today\'s labels and classes', async () => {
    const { buttons } = await start();
    expect(buttons.map(({ label, icon }) => ({ label, icon }))).toEqual([
      { label: 'Draw selection polygon', icon: 'mapbox-gl-draw_polygon mapbox-gl-draw_ctrl-draw-btn' },
      { label: 'Clear selection polygon', icon: 'mapbox-gl-draw_trash mapbox-gl-draw_ctrl-draw-btn' }
    ]);
  });

  it('adds the polygon already in the page', async () => {
    await start(square);
    expect(drawCalls.added).toEqual([{ type: 'Feature', properties: {}, geometry: square }]);
  });

  it('adds nothing when the page has no polygon', async () => {
    await start();
    expect(drawCalls.added).toEqual([]);
  });

  it('a created polygon becomes the selection', async () => {
    const { handlers, update } = await start();
    drawCalls.features = [{ geometry: { type: 'Point' } }, { geometry: square }];
    await handlers.get('draw.create')!();
    expect(update).toHaveBeenCalledWith(square);
  });

  it('deleting every feature clears the selection', async () => {
    const { handlers, update } = await start();
    await handlers.get('draw.delete')!();
    expect(update).toHaveBeenCalledWith(null);
  });

  it('features without a polygon change nothing', async () => {
    const { handlers, update } = await start();
    drawCalls.features = [{ geometry: { type: 'Point' } }];
    await handlers.get('draw.update')!();
    expect(update).not.toHaveBeenCalled();
  });

  it('the draw button starts polygon mode with a crosshair', async () => {
    const { buttons, canvas } = await start();
    buttons[0].click();
    expect(drawCalls.modes).toEqual(['draw_polygon']);
    expect(buttons[0].setPressed).toHaveBeenCalledWith(true);
    expect(canvas.style.cursor).toBe('crosshair');
  });

  it('mode changes press and release the draw button', async () => {
    const { handlers, buttons, canvas } = await start();
    handlers.get('draw.modechange')!({ mode: 'simple_select' });
    expect(buttons[0].setPressed).toHaveBeenCalledWith(false);
    expect(canvas.style.cursor).toBe('');
  });

  it('mapDraw.clear(true) leaves the selection alone and clear() empties it', async () => {
    const { instance, update } = await start();
    const draw = await instance.get<{ clear(skip?: boolean): void }>('mapDraw');
    draw.clear(true);
    expect(drawCalls.deleteAll).toBe(1);
    await Promise.resolve();
    expect(update).not.toHaveBeenCalled();
    draw.clear();
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(null));
  });

  it('the clear button empties the selection', async () => {
    const { buttons, update } = await start();
    buttons[1].click();
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(null));
  });

  it('teardown removes the control', async () => {
    const { map, teardown, handlers } = await start();
    teardown();
    expect(map.removeControl).toHaveBeenCalledTimes(1);
    expect(handlers.size).toBe(0);
  });
});
