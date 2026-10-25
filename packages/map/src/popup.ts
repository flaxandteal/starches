import { Popup } from 'maplibre-gl';
import type { Map as MLMap, MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { callSwappable } from '@starches/core';
import type { MapHost } from './host.js';
import type { TargetingMap } from './reset-control.js';
import { isTouch } from './touch.js';

declare global {
  interface Window {
    map: TargetingMap;
  }
  const bootstrap: {
    Offcanvas: {
      getOrCreateInstance: (el: HTMLElement) => { show: () => void; hide: () => void };
    };
  };
}

export const SELECTED_SOURCE = 'assets-selected';
export const SELECTED_LAYER = 'assets-selected';

/** Update the selected-feature layer with a single feature (or clear it) */
export function selectFeature(map: MLMap, feature?: GeoJSON.Feature | null) {
  const source = map.getSource(SELECTED_SOURCE);
  if (!source || !('setData' in source)) return;
  (source as any).setData({
    type: 'FeatureCollection',
    features: feature ? [feature] : []
  });
}

/** Select the nearest asset feature at the given coordinates and return it. */
export function selectFeatureAtCoordinates(map: MLMap, lng: number, lat: number): GeoJSON.Feature | null {
  const source = map.getSource('assets');
  if (!source || !('_data' in source)) return null;
  const data = (source as any)._data as FeatureCollection;
  if (!data?.features) return null;

  let best: GeoJSON.Feature | null = null;
  let bestDist = Infinity;
  for (const f of data.features) {
    if (f.geometry.type !== 'Point') continue;
    const [fLng, fLat] = (f.geometry as GeoJSON.Point).coordinates;
    const d = (fLng - lng) ** 2 + (fLat - lat) ** 2;
    if (d < bestDist) { bestDist = d; best = f; }
  }
  if (best && bestDist < 0.0001) {
    selectFeature(map, best);
    return best;
  }
  return null;
}

/** Adds a popup; MapLibre moves focus into it, and Escape closes it and puts focus back where it was. */
function openPopup(map: MLMap, coordinates: [number, number], html: string) {
  const opener = document.activeElement;
  const popup = new Popup({ maxWidth: '320px' }).setLngLat(coordinates).setHTML(html).addTo(map);
  popup.getElement().addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    popup.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  });
}

export type PopupFields = { title: string; description: string; url: string; [extra: string]: unknown };

/** Popup text for a marker; markers drawn from the index carry no title, so it loads from the fragment on open. */
export async function defaultPopupFields(host: MapHost, props: Record<string, any>): Promise<PopupFields> {
  if (props.title || !props.hash) return { title: props.title, description: props.description || '', url: props.url || '#' };
  const fragment = await host.loadFragment(props.hash);
  return {
    title: fragment.meta.title,
    description: fragment.meta.rawContent ?? '',
    url: (await host.searchQuery(fragment.url)) || '#',
  };
}

/** The popup fields for a marker: the site's `popupFields` when it provided one, else the default. */
export function popupFields(host: MapHost, props: Record<string, any>): Promise<PopupFields> {
  return callSwappable('popupFields', defaultPopupFields, host, props);
}

async function excerptOf(description: string): Promise<string> {
  return DOMPurify.sanitize(await marked.parse(description.trim()));
}

/**
 * Render the dialog/offcanvas/popup for a feature without any click event context.
 * Used by resultFunction (click on map) and by the pagefind "view on map" flow,
 * which fires this after a programmatic flyTo settles.
 */
export async function showFeaturePopup(host: MapHost, feature: GeoJSON.Feature | null) {
  if (!feature || feature.geometry.type !== 'Point') return;
  const coordinates = (feature.geometry as GeoJSON.Point).coordinates.slice() as [number, number];
  const props = (feature.properties || {}) as Record<string, unknown>;
  const { description, ...fields } = await popupFields(host, props);
  const excerpt = await excerptOf(description);

  const mapDialogTemplate = await host.popupTemplate;
  if (typeof mapDialogTemplate !== 'function') {
    console.error('Map dialog template failed to load');
    return;
  }
  const renderedHtml = mapDialogTemplate({ ...fields, excerpt, location: coordinates });

  if (isTouch()) {
    const offcanvasContent = document.getElementById("map-offcanvas__content");
    if (offcanvasContent) offcanvasContent.innerHTML = renderedHtml;
    const offcanvasEl = document.getElementById("map-offcanvas");
    if (offcanvasEl) {
      const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl);
      offcanvas.show();
    }
  } else {
    openPopup(window.map, coordinates, renderedHtml);
  }
}

export async function resultFunction(host: MapHost, map: TargetingMap, e: MapMouseEvent & { features?: any[] }) {
  if (!e.features || e.features.length === 0) {
    console.warn('No features found at click location');
    return;
  }

  const feature = e.features[0];
  selectFeature(map, feature);
  const { description, ...fields } = await popupFields(host, feature.properties);
  const excerpt = await excerptOf(description);
  const coordinates: number[] = feature.geometry.coordinates.slice();
  const lngLat = e.lngLat;

  map.stop();
  map.targeting = coordinates;
  const touch = isTouch();

  const mapDialogTemplate = await host.popupTemplate;
  if (typeof mapDialogTemplate !== 'function') {
    console.error('Map dialog template failed to load');
    return;
  }
  const renderedHtml = mapDialogTemplate({ ...fields, excerpt, location: coordinates });

  if (touch) {
    const offcanvasContent = document.getElementById("map-offcanvas__content");
    if (offcanvasContent) {
      offcanvasContent.innerHTML = renderedHtml;
    }

    const offcanvasEl = document.getElementById("map-offcanvas");
    if (offcanvasEl) {
      const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl);
      offcanvas.show();
    }
  } else {
    // (maplibre)
    // Ensure that if the map is zoomed out such that multiple
    // copies of the feature are visible, the popup appears
    // over the copy being pointed to.
    while (Math.abs(lngLat.lng - coordinates[0]) > 180) {
      coordinates[0] += lngLat.lng > coordinates[0] ? 360 : -360;
    }

    openPopup(window.map, coordinates as [number, number], renderedHtml);
  }
}
