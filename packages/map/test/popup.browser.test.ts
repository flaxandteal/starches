import { brand } from '@starches/contracts/runtime';
import { Map as MLMap } from 'maplibre-gl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapPopup } from '@starches/components/map-popup.js';
void MapPopup; // registers the element
import { showFeaturePopup } from '../src/popup.js';

const feature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [1, 2] },
  properties: { title: 'A chapel', description: 'By the **quay**', url: '/chapel' },
} as GeoJSON.Feature;

let map: MLMap;
let opener: HTMLButtonElement;

const popupRoot = () => document.querySelector(`${brand.elementPrefix}-map-popup`)!.shadowRoot!;

beforeEach(() => {
  const container = document.body.appendChild(document.createElement('div'));
  container.style.cssText = 'width: 400px; height: 300px;';
  map = new MLMap({ container, style: { version: 8, sources: {}, layers: [] }, center: [1, 2], zoom: 5 });
  window.map = map as any;
  opener = document.body.appendChild(document.createElement('button'));
  opener.focus();
});

afterEach(() => {
  map.remove();
  document.body.replaceChildren();
});

describe('map popup', () => {
  it('shows the title, description and link from popupFields', async () => {
    await showFeaturePopup({} as any, feature);
    const root = popupRoot();
    await vi.waitFor(() => expect(root.querySelector('h3')!.textContent).toBe('A chapel'));
    expect(root.querySelector('[part=excerpt] strong')!.textContent).toBe('quay');
    expect(root.querySelector('a')!.getAttribute('href')).toBe('/chapel');
  });

  it('uses the markup of a site template', async () => {
    document.body.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="map-popup"><b class="mine" data-field="title"></b></template>`);
    await showFeaturePopup({} as any, feature);
    await vi.waitFor(() => expect(popupRoot().querySelector('.mine')!.textContent).toBe('A chapel'));
    expect(popupRoot().querySelector('h3')).toBeNull();
  });

  it('shows an image tag in the title as text and drops its handler from the description', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await showFeaturePopup({} as any, { ...feature, properties: { title: evil, description: evil, url: '/a' } });
    await vi.waitFor(() => expect(popupRoot().querySelector('h3')!.textContent).toBe(evil));
    expect(popupRoot().querySelector('[onerror]')).toBeNull();
  });

  it('closes on Escape and returns focus to the opener', async () => {
    await showFeaturePopup({} as any, feature);
    await vi.waitFor(() => expect(document.activeElement).not.toBe(opener));
    popupRoot().querySelector('a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(document.querySelector(`${brand.elementPrefix}-map-popup`)).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('releases its record when it closes', async () => {
    const selection = { select: vi.fn(), release: vi.fn() };
    await showFeaturePopup({} as any, { ...feature, properties: { ...feature.properties, hash: 'h1' } }, selection);
    await vi.waitFor(() => expect(document.activeElement).not.toBe(opener));
    expect(selection.release).not.toHaveBeenCalled();
    popupRoot().querySelector('a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(selection.release).toHaveBeenCalledWith('h1');
  });
});
