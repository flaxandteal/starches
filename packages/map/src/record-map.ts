import { ContextConsumer } from '@lit/context';
import { LitElement, html, nothing } from 'lit';
import { brand } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { define, recordContext } from '@starches/components';
import { showGeojsonModal } from './geojson-preview.js';
import { RecordMapController, hasLocation } from './record-map-controller.js';

const tag = `${brand.elementPrefix}-record-map`;
// In light DOM, so the layout the map needs goes on the document. The theme sizes the element, often as a flex item, where a percentage height would not resolve.
const layout = new CSSStyleSheet();
layout.replaceSync(`${tag} { display: block; position: relative; } ${tag}[hidden] { display: none; } ${tag} > .record-map { position: absolute; inset: 0; }`);

/** The record page's map of the record in context; hidden unless the page template sets `map: true` and the record has a location. */
export class RecordMap extends LitElement {
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });
  controller = new RecordMapController(this);

  get shown() {
    const record = this.record.value;
    return record?.map && hasLocation(record) ? record : undefined;
  }

  connectedCallback() {
    super.connectedCallback();
    if (!document.adoptedStyleSheets.includes(layout)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, layout];
  }

  willUpdate() {
    this.hidden = !this.shown;
  }

  // MapLibre's stylesheet targets `.maplibregl-*` from the page, so the map stays in light DOM.
  protected createRenderRoot() {
    return this;
  }

  render() {
    return this.shown ? html`<div class="record-map"></div>` : nothing;
  }
}

define('record-map', RecordMap);

// The full view's geometry links open in a dialog, in the record map's style.
siteInstance().provide('geojsonPreview', (geojson: object) => {
  showGeojsonModal(geojson, document.querySelector<RecordMap>(tag)?.controller.map);
});

type RecordMapTag = Record<`${typeof brand.elementPrefix}-record-map`, RecordMap>;

declare global {
  interface HTMLElementTagNameMap extends RecordMapTag {}
}
