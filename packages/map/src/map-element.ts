import { LitElement, html } from 'lit';
import { brand } from '@starches/contracts/runtime';
import { define } from '@starches/components/define.js';
import { MapController } from './map-controller.js';

/** The page's map; its MapLibre lifecycle, layers and features live in `MapController`. */
export class MapElement extends LitElement {
  static properties = {
    center: { type: Array },
    zoom: { type: Number },
    mobileZoom: { type: Number, attribute: 'mobile-zoom' },
    primary: { type: Boolean },
    toolbarLabel: { attribute: 'toolbar-label' },
  };

  declare center: [number, number];
  declare zoom: number;
  declare mobileZoom: number | undefined;
  declare primary: boolean;
  declare toolbarLabel: string;

  controller = new MapController(this);

  constructor() {
    super();
    this.center = [0, 0];
    this.zoom = 5;
    this.primary = false;
    this.toolbarLabel = 'Map controls';
  }

  // MapLibre's stylesheet and the themes' control styles target `.maplibregl-*` from the page, so the map stays in light DOM.
  protected createRenderRoot() {
    return this;
  }

  render() {
    return html`<div class="map"></div>`;
  }
}

define('map', MapElement);

type MapTag = Record<`${typeof brand.elementPrefix}-map`, MapElement>;

declare global {
  interface HTMLElementTagNameMap extends MapTag {}
}
