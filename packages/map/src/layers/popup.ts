import { Popup } from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { brand } from '@starches/contracts';
import { callSwappable } from '@starches/core';
import type { MapHost } from '../element/host.js';
import type { TargetingMap } from '../features/reset-control.js';
import { isTouch } from '../features/touch.js';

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
export async function selectFeatureAtCoordinates(map: MLMap, lng: number, lat: number): Promise<GeoJSON.Feature | null> {
  const source = map.getSource<GeoJSONSource>('assets');
  if (!source) return null;
  const data = await source.getData() as FeatureCollection;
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

/** Publishes the record chosen on the map; `release` clears it only while it is still the chosen one. */
export interface Selection {
  select(id: string): void;
  release(id: string): void;
}

type PopupElement = HTMLElement & { data: Record<string, unknown>; updateComplete?: Promise<unknown> };

/** Adds a popup; focus moves into it, and Escape closes it and puts focus back where it was. Closing it releases `hash`. */
async function openPopup(map: MLMap, coordinates: [number, number], content: PopupElement, hash: unknown, selection?: Selection) {
  const opener = document.activeElement;
  const popup = new Popup({ maxWidth: '320px' }).setLngLat(coordinates).setDOMContent(content).addTo(map);
  if (selection && typeof hash === 'string') popup.on('close', () => selection.release(hash));
  popup.getElement().addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    popup.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  });
  await content.updateComplete;
  content.focus();
}

export type PopupFields = { title: string; description: string; url: string; [extra: string]: unknown };

/** Popup text for a marker; markers drawn from the index carry no title, so it loads from its card on open. */
export async function defaultPopupFields(host: MapHost, props: Record<string, any>): Promise<PopupFields> {
  if (props.title || !props.hash) return { title: props.title, description: props.description || '', url: props.url || '#' };
  const card = await host.cards.get(props.hash);
  return {
    title: card.title,
    description: card.rawContent ?? '',
    url: (await host.searchQuery(card.url)) || '#',
  };
}

/** The popup fields for a marker: the site's `popupFields` when it provided one, else the default. */
export function popupFields(host: MapHost, props: Record<string, any>): Promise<PopupFields> {
  return callSwappable('popupFields', defaultPopupFields, host, props);
}

/** The popup element for a marker; the description goes in as `excerpt`, which the component renders as sanitised markdown. */
async function popupElement(host: MapHost, props: Record<string, any>, location: number[]): Promise<PopupElement> {
  const { description, ...fields } = await popupFields(host, props);
  const el = document.createElement(`${brand.elementPrefix}-map-popup`) as PopupElement;
  el.data = { ...fields, excerpt: description, location };
  return el;
}

function showInOffcanvas(content: PopupElement) {
  document.getElementById('map-offcanvas__content')?.replaceChildren(content);
  const offcanvasEl = document.getElementById('map-offcanvas');
  if (offcanvasEl) bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl).show();
}

/**
 * Render the dialog/offcanvas/popup for a feature without any click event context.
 * Used by resultFunction (click on map) and by the pagefind "view on map" flow,
 * which fires this after a programmatic flyTo settles.
 */
export async function showFeaturePopup(host: MapHost, feature: GeoJSON.Feature | null, selection?: Selection) {
  if (!feature || feature.geometry.type !== 'Point') return;
  const coordinates = (feature.geometry as GeoJSON.Point).coordinates.slice() as [number, number];
  const props = (feature.properties || {}) as Record<string, unknown>;
  const content = await popupElement(host, props, coordinates);

  if (isTouch()) showInOffcanvas(content);
  else await openPopup(window.map, coordinates, content, props.hash, selection);
}

export async function resultFunction(host: MapHost, map: TargetingMap, e: MapMouseEvent & { features?: any[] }, selection: Selection) {
  if (!e.features || e.features.length === 0) {
    console.warn('No features found at click location');
    return;
  }

  const feature = e.features[0];
  selectFeature(map, feature);
  const coordinates: number[] = feature.geometry.coordinates.slice();
  const lngLat = e.lngLat;
  const content = await popupElement(host, feature.properties, coordinates);

  map.stop();
  map.targeting = coordinates;
  const hash = feature.properties?.hash;
  if (typeof hash === 'string') selection.select(hash);
  const touch = isTouch();

  if (touch) {
    showInOffcanvas(content);
  } else {
    // (maplibre)
    // Ensure that if the map is zoomed out such that multiple
    // copies of the feature are visible, the popup appears
    // over the copy being pointed to.
    while (Math.abs(lngLat.lng - coordinates[0]) > 180) {
      coordinates[0] += lngLat.lng > coordinates[0] ? 360 : -360;
    }

    await openPopup(window.map, coordinates as [number, number], content, hash, selection);
  }
}
