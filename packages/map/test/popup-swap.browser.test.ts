import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Handlebars from 'handlebars';
import { brand } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { showFeaturePopup } from '../src/popup.js';
import { defaultPopupFields } from '../src/index.js';

const template = Handlebars.compile('<h3>{{title}}</h3><div class="body">{{{excerpt}}}</div><p id="heritage">{{heritageId}}</p>');
const host = { popupTemplate: Promise.resolve(template) } as any;
const feature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [1, 2] },
  properties: { title: 'A chapel', description: 'By the quay', url: '/a', registerId: 'R7' },
} as GeoJSON.Feature;

let content: HTMLElement;

beforeEach(() => {
  delete (globalThis as any)[Symbol.for(`${brand.slug}:instance`)];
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
    siteInstance().provide('popupFields', async (h: any, props: any) => ({
      ...(await defaultPopupFields(h, props)),
      heritageId: props.registerId,
    }));
    await showFeaturePopup(host, feature);
    expect(content.querySelector('h3')!.textContent).toBe('A chapel');
    expect(content.querySelector('#heritage')!.textContent).toBe('R7');
  });

  it('shows markup in a swapped title as text and strips handlers from the description', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    siteInstance().provide('popupFields', async () => ({ title: evil, description: evil, url: '/a' }));
    await showFeaturePopup(host, feature);
    expect(content.querySelector('h3')!.textContent).toBe(evil);
    expect(content.querySelector('.body img')).not.toBeNull();
    expect(content.querySelector('[onerror]')).toBeNull();
  });

  it('falls back to the default and emits error when the swap throws', async () => {
    const errors = vi.fn();
    siteInstance().on('error', errors);
    siteInstance().provide('popupFields', async () => { throw new Error('boom'); });
    await showFeaturePopup(host, feature);
    expect(content.querySelector('h3')!.textContent).toBe('A chapel');
    expect(errors).toHaveBeenCalledTimes(1);
  });
});
