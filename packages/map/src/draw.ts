import type { Polygon } from 'geojson';
// @ts-expect-error site-provided and not installed here, so it has no types
import MapboxDraw from '@mapbox/mapbox-gl-draw';
import type { MapFeature } from './feature.js';

/** The page's selection polygon, supplied by the map page because search state lives outside this package. */
export interface SelectionPolygonService {
  current(): Promise<Polygon | null>;
  update(polygon: Polygon | null): Promise<void>;
}

/** What the draw feature provides so the reset-view control and the clear-search button can remove the polygon. */
export interface MapDrawService {
  clear(skipCallback?: boolean): void;
}

const rootStyle = () => getComputedStyle(document.documentElement);
const cssVar = (name: string, fallback: string): string => rootStyle().getPropertyValue(name).trim() || fallback;
const cssNum = (name: string, fallback: number): number => {
  const v = rootStyle().getPropertyValue(name).trim();
  return v ? parseFloat(v) : fallback;
};

export const drawFeature: MapFeature = {
  name: 'draw',
  async setup({ map, instance, addButton }) {
    const selection = await instance.get<SelectionPolygonService>('selectionPolygon');

    // MapboxDraw's class names are Mapbox's; point them at MapLibre's
    MapboxDraw.constants.classes.CANVAS = 'maplibregl-canvas';
    MapboxDraw.constants.classes.CONTROL_BASE = 'maplibregl-ctrl';

    const drawColor = cssVar('--map-draw-color', '#09549f');
    const drawFillOpacity = cssNum('--map-draw-fill-opacity', 0.1);
    const drawLineWidth = cssNum('--map-draw-line-width', 2);
    const drawMidpointRadius = cssNum('--map-draw-midpoint-radius', 3);
    const drawVertexRadius = cssNum('--map-draw-vertex-radius', 3);
    const drawVertexStrokeRadius = cssNum('--map-draw-vertex-stroke-radius', 5);
    const drawVertexStrokeColor = cssVar('--map-draw-vertex-stroke-color', '#fff');

    const drawStyles = [
      {
        id: 'gl-draw-polygon-fill-inactive',
        type: 'fill',
        filter: ['all', ['==', 'active', 'false'], ['==', '$type', 'Polygon'], ['!=', 'mode', 'static']],
        paint: { 'fill-color': drawColor, 'fill-outline-color': drawColor, 'fill-opacity': drawFillOpacity }
      },
      {
        id: 'gl-draw-polygon-fill-active',
        type: 'fill',
        filter: ['all', ['==', 'active', 'true'], ['==', '$type', 'Polygon']],
        paint: { 'fill-color': drawColor, 'fill-outline-color': drawColor, 'fill-opacity': drawFillOpacity }
      },
      {
        id: 'gl-draw-polygon-stroke-inactive',
        type: 'line',
        filter: ['all', ['==', 'active', 'false'], ['==', '$type', 'Polygon'], ['!=', 'mode', 'static']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': drawColor, 'line-width': drawLineWidth }
      },
      {
        id: 'gl-draw-polygon-stroke-active',
        type: 'line',
        filter: ['all', ['==', 'active', 'true'], ['==', '$type', 'Polygon']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': drawColor, 'line-dasharray': [0.2, 2], 'line-width': drawLineWidth }
      },
      {
        id: 'gl-draw-polygon-midpoint',
        type: 'circle',
        filter: ['all', ['==', '$type', 'Point'], ['==', 'meta', 'midpoint']],
        paint: { 'circle-radius': drawMidpointRadius, 'circle-color': drawColor }
      },
      {
        id: 'gl-draw-polygon-and-line-vertex-stroke-inactive',
        type: 'circle',
        filter: ['all', ['==', 'meta', 'vertex'], ['==', '$type', 'Point'], ['!=', 'mode', 'static']],
        paint: { 'circle-radius': drawVertexStrokeRadius, 'circle-color': drawVertexStrokeColor }
      },
      {
        id: 'gl-draw-polygon-and-line-vertex-inactive',
        type: 'circle',
        filter: ['all', ['==', 'meta', 'vertex'], ['==', '$type', 'Point'], ['!=', 'mode', 'static']],
        paint: { 'circle-radius': drawVertexRadius, 'circle-color': drawColor }
      }
    ];
    const draw = new MapboxDraw({
      displayControlsDefault: false,
      controls: {},
      styles: drawStyles
    });
    map.addControl(draw);

    // The first polygon becomes the selection; no features clears it; features without a polygon change nothing
    const updateSelection = async () => {
      const data = draw.getAll();
      if (data.features.length === 0) {
        await selection.update(null);
        return;
      }
      const firstPolygon = data.features.find((feature: GeoJSON.Feature) => feature.geometry.type === 'Polygon');
      if (firstPolygon) await selection.update(firstPolygon.geometry as Polygon);
    };
    map.on('draw.create', updateSelection);
    map.on('draw.update', updateSelection);
    map.on('draw.delete', updateSelection);

    const drawButton = addButton({
      label: 'Draw selection polygon',
      icon: 'mapbox-gl-draw_polygon mapbox-gl-draw_ctrl-draw-btn',
      pressed: false,
      onClick() {
        // Delete any existing polygon before drawing new one
        draw.deleteAll();
        draw.changeMode('draw_polygon');
        drawButton.setPressed(true);
        map.getCanvas().style.cursor = 'crosshair';
      }
    });

    const clear = (skipCallback = false) => {
      draw.deleteAll();
      drawButton.setPressed(false);
      map.getCanvas().style.cursor = '';
      if (!skipCallback) updateSelection();
    };
    addButton({
      label: 'Clear selection polygon',
      icon: 'mapbox-gl-draw_trash mapbox-gl-draw_ctrl-draw-btn',
      onClick: () => clear()
    });

    const onModeChange = (e: { mode: string }) => {
      const isDrawing = e.mode === 'draw_polygon';
      drawButton.setPressed(isDrawing);
      map.getCanvas().style.cursor = isDrawing ? 'crosshair' : '';
    };
    map.on('draw.modechange', onModeChange);

    const existingPolygon = await selection.current();
    if (existingPolygon) {
      draw.add({
        type: 'Feature',
        properties: {},
        geometry: existingPolygon
      });
    }

    instance.provide('mapDraw', { clear } satisfies MapDrawService);

    return () => {
      map.off('draw.create', updateSelection);
      map.off('draw.update', updateSelection);
      map.off('draw.delete', updateSelection);
      map.off('draw.modechange', onModeChange);
      map.removeControl(draw);
    };
  }
};
