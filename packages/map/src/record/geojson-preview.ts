import { Map as MLMap } from 'maplibre-gl';
import { debug, debugError } from '@starches/core/page';
import { geometryBbox } from '../search/bbox.js';
import type { Bbox } from '../search/spatial.js';

let geojsonModalMap: MLMap | null = null;
const dialogsSetUp = new WeakSet<HTMLDialogElement>();

/** The bounding box of a feature collection or a feature; infinite when neither has coordinates. */
export function computeGeojsonBbox(geojson: any): Bbox {
  const box: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
  const features = geojson.features || (geojson.geometry ? [geojson] : []);
  for (const f of features) {
    const geom = f.geometry || f;
    if (!geom.coordinates) continue;
    const [minLng, minLat, maxLng, maxLat] = geometryBbox(geom);
    box[0] = Math.min(box[0], minLng);
    box[1] = Math.min(box[1], minLat);
    box[2] = Math.max(box[2], maxLng);
    box[3] = Math.max(box[3], maxLat);
  }
  return box;
}

function setupGeojsonModal(dialog: HTMLDialogElement): void {
  const closeBtn = document.getElementById('geojson-dialog__close');
  closeBtn?.addEventListener('click', () => dialog.close());

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  dialog.addEventListener('close', () => {
    if (geojsonModalMap) {
      geojsonModalMap.remove();
      geojsonModalMap = null;
    }
  });
}

/** Shows a geometry on a map in the page's `#geojson-dialog`, in `sourceMap`'s style when there is one. */
export function showGeojsonModal(geojson: object, sourceMap?: MLMap): void {
  debug('[geojson-modal] showGeojsonModal called, data:', geojson);
  const dialog = document.getElementById('geojson-dialog') as HTMLDialogElement | null;
  debug('[geojson-modal] dialog element:', dialog);
  if (!dialog) return;
  if (!dialogsSetUp.has(dialog)) {
    dialogsSetUp.add(dialog);
    setupGeojsonModal(dialog);
  }

  dialog.showModal();

  requestAnimationFrame(() => {
    const container = document.getElementById('geojson-dialog__map');
    debug('[geojson-modal] map container:', container, 'dimensions:', container?.offsetWidth, 'x', container?.offsetHeight);
    if (!container) return;

    // Clean up any previous map
    if (geojsonModalMap) {
      geojsonModalMap.remove();
      geojsonModalMap = null;
    }

    // Reuse the record map's style, or fall back to the same tile source
    debug('[geojson-modal] sourceMap:', !!sourceMap);
    const style = (sourceMap && typeof sourceMap.getStyle === 'function')
      ? structuredClone(sourceMap.getStyle())
      : 'https://tiles.openfreemap.org/styles/bright';
    debug('[geojson-modal] style type:', typeof style === 'string' ? style : 'cloned object');

    geojsonModalMap = new MLMap({
      container,
      style,
      pitch: 0,
      bearing: 0,
      center: [0, 0],
      zoom: 1,
    });

    geojsonModalMap.on('error', (e: any) => debugError('[geojson-modal] map error:', e));
    geojsonModalMap.on('load', () => {
      debug('[geojson-modal] map loaded');
      if (!geojsonModalMap) return;

      geojsonModalMap.addSource('geojson-preview', {
        type: 'geojson',
        data: geojson as any,
      });

      geojsonModalMap.addLayer({
        id: 'geojson-preview-fill',
        type: 'fill',
        source: 'geojson-preview',
        paint: {
          'fill-color': '#3388ff',
          'fill-opacity': 0.2,
        },
      });

      geojsonModalMap.addLayer({
        id: 'geojson-preview-line',
        type: 'line',
        source: 'geojson-preview',
        paint: {
          'line-color': '#3388ff',
          'line-width': 3,
        },
      });

      geojsonModalMap.addLayer({
        id: 'geojson-preview-point',
        type: 'circle',
        source: 'geojson-preview',
        paint: {
          'circle-radius': 6,
          'circle-color': '#3388ff',
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 2,
        },
      });

      const bbox = computeGeojsonBbox(geojson);
      if (isFinite(bbox[0])) {
        geojsonModalMap.fitBounds(bbox, { padding: 40, animate: false });
      }
    });
  });
}
