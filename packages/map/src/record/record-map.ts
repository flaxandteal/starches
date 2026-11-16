import { consume } from '@lit/context';
import { LitElement, css, html, nothing, unsafeCSS } from 'lit';
import { state } from 'lit/decorators.js';
import { brand } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { define, recordContext, type AssetRecord } from '@starches/components';
import { showGeojsonModal } from './geojson-preview.js';
import { RecordMapController, hasLocation } from './record-map-controller.js';

const tag = `${brand.elementPrefix}-record-map`;
const selector = unsafeCSS(tag);
// In light DOM, so the layout the map needs goes on the document. The theme sizes the element, often as a flex item, where a percentage height would not resolve.
const layout = css`
  ${selector} {
    display: block;
    position: relative;
  }

  ${selector} > .record-map {
    position: absolute;
    inset: 0;
  }

  ${selector}[hidden] {
    display: none;
  }
`.styleSheet!;

/** The record page's map of the record in context; hidden unless the page template sets `map: true` and the record has a location. */
export class RecordMap extends LitElement {
  @consume({ context: recordContext, subscribe: true })
  @state()
  private record?: AssetRecord;

  controller = new RecordMapController(this);

  get shown() {
    return this.record?.map && hasLocation(this.record) ? this.record : undefined;
  }

  // MapLibre's stylesheet targets `.maplibregl-*` from the page, so the map stays in light DOM.
  protected createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    if (!document.adoptedStyleSheets.includes(layout)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, layout];
  }

  willUpdate() {
    this.hidden = !this.shown;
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
