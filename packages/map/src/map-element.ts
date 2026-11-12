import { LitElement, html, nothing } from 'lit';
import { brand } from '@starches/contracts/runtime';
import { define } from '@starches/components/define.js';
import { MapController } from './map-controller.js';
import type { MapFeatures } from './map-features.js';

const skipStyles = new CSSStyleSheet();
skipStyles.replaceSync(`
  ${brand.elementPrefix}-map .skip-link { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  ${brand.elementPrefix}-map .skip-link:focus { position: static; width: auto; height: auto; clip: auto; display: block; padding: 0.5rem; background: Canvas; color: LinkText; }
`);

/** The page's map; its MapLibre lifecycle, layers and features live in `MapController`. */
export class MapElement extends LitElement {
  static properties = {
    center: { type: Array },
    zoom: { type: Number },
    mobileZoom: { type: Number, attribute: 'mobile-zoom' },
    primary: { type: Boolean },
    toolbarLabel: { attribute: 'toolbar-label' },
    skipLabel: { attribute: 'skip-label' },
    hasList: { state: true },
  };

  declare center: [number, number];
  declare zoom: number;
  declare mobileZoom: number | undefined;
  declare primary: boolean;
  declare toolbarLabel: string;
  declare skipLabel: string;
  declare hasList: boolean;

  controller = new MapController(this);

  constructor() {
    super();
    this.center = [0, 0];
    this.zoom = 5;
    this.primary = false;
    this.toolbarLabel = 'Map controls';
    this.skipLabel = 'Skip the map to the list of places';
    this.hasList = false;
  }

  // The bundle runs after the page is parsed, so a list placed after the map is already there.
  connectedCallback() {
    super.connectedCallback();
    this.hasList = this.listElement() !== null;
    if (!document.adoptedStyleSheets.includes(skipStyles)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, skipStyles];
  }

  private listElement() {
    return document.querySelector<MapFeatures>(`${brand.elementPrefix}-map-features`);
  }

  private skip(e: Event) {
    e.preventDefault();
    this.listElement()?.focusList();
  }

  // MapLibre's stylesheet and the themes' control styles target `.maplibregl-*` from the page, so the map stays in light DOM.
  protected createRenderRoot() {
    return this;
  }

  render() {
    return html`${this.hasList ? html`<a class="skip-link" href="#" @click=${this.skip}>${this.skipLabel}</a>` : nothing}<div class="map"></div>`;
  }
}

define('map', MapElement);

type MapTag = Record<`${typeof brand.elementPrefix}-map`, MapElement>;

declare global {
  interface HTMLElementTagNameMap extends MapTag {}
}
