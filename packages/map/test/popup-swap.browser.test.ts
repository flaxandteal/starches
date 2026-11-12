import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { brand, type CoreApi } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { MapPopup } from '@starches/components/map-popup';
void MapPopup; // registers the element
import { showFeaturePopup } from '../src/popup.js';
import { defaultPopupFields } from '../src/index.js';

// A fresh site instance per test; the page's one instance is module state.
const fresh = vi.hoisted(() => ({ instance: undefined as CoreApi | undefined }));
// By file path: core's own callSwappable reads the instance from this module, which no door can reach.
vi.mock('/packages/core/src/create-instance.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@starches/core')>();
  return { ...actual, siteInstance: () => (fresh.instance ??= actual.createSiteInstance()) };
});

const host = {} as any;
const feature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [1, 2] },
  properties: { title: 'A chapel', description: 'By the quay', url: '/a', registerId: 'R7' },
} as GeoJSON.Feature;

let content: HTMLElement;
const root = () => content.querySelector(`${brand.elementPrefix}-map-popup`)!.shadowRoot!;

beforeEach(() => {
  fresh.instance = undefined;
  // A touch device shows the popup in the offcanvas, which needs no map.
  (window as any).ontouchstart = null;
  (globalThis as any).bootstrap = { Offcanvas: { getOrCreateInstance: () => ({ show() {}, hide() {} }) } };
  content = document.body.appendChild(document.createElement('div'));
  content.id = 'map-offcanvas__content';
  const shell = document.body.appendChild(document.createElement('div'));
  shell.id = 'map-offcanvas';
});

afterEach(() => {
  delete (window as any).ontouchstart;
  document.body.replaceChildren();
});

describe('popupFields swap', () => {
  it('shows a field a site adds when its template binds it', async () => {
    document.body.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="map-popup"><h3 data-field="title"></h3><p id="heritage" data-field="heritageId"></p></template>`);
    siteInstance().provide('popupFields', async (h: any, props: any) => ({
      ...(await defaultPopupFields(h, props)),
      heritageId: props.registerId,
    }));
    await showFeaturePopup(host, feature);
    await vi.waitFor(() => expect(root().querySelector('h3')!.textContent).toBe('A chapel'));
    expect(root().querySelector('#heritage')!.textContent).toBe('R7');
  });

  it('shows markup in a swapped title as text and strips handlers from the description', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    siteInstance().provide('popupFields', async () => ({ title: evil, description: evil, url: '/a' }));
    await showFeaturePopup(host, feature);
    await vi.waitFor(() => expect(root().querySelector('h3')!.textContent).toBe(evil));
    expect(root().querySelector('[part=excerpt] img')).not.toBeNull();
    expect(root().querySelector('[onerror]')).toBeNull();
  });

  it('falls back to the default and emits error when the swap throws', async () => {
    const errors = vi.fn();
    siteInstance().on('error', errors);
    siteInstance().provide('popupFields', async () => { throw new Error('boom'); });
    await showFeaturePopup(host, feature);
    await vi.waitFor(() => expect(root().querySelector('h3')!.textContent).toBe('A chapel'));
    expect(errors).toHaveBeenCalledTimes(1);
  });
});
