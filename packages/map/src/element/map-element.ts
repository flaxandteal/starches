import { LitElement, css, html, nothing, unsafeCSS } from 'lit';
import { property, state } from 'lit/decorators.js';
import { brand } from '@starches/contracts/runtime';
import { define } from '@starches/components';
import { MapController } from './map-controller.js';
import type { MapFeatures } from '../list/map-features.js';

const tag = unsafeCSS(`${brand.elementPrefix}-map`);
// In light DOM, so the skip link's styles go on the document.
const skipStyles = css`
  ${tag} .skip-link {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  ${tag} .skip-link:focus {
    display: block;
    position: static;
    width: auto;
    height: auto;
    padding: 0.5rem;
    clip: auto;
    color: LinkText;
    background: Canvas;
  }
`.styleSheet!;

/** The page's map; its MapLibre lifecycle, layers and features live in `MapController`. */
export class MapElement extends LitElement {
  @property({ type: Array })
  center: [number, number] = [0, 0];

  @property({ type: Number })
  zoom = 5;

  @property({ type: Number, attribute: 'mobile-zoom' })
  mobileZoom: number | undefined;

  @property({ type: Boolean })
  primary = false;

  @property({ attribute: 'toolbar-label' })
  toolbarLabel = 'Map controls';

  @property({ attribute: 'skip-label' })
  skipLabel = 'Skip the map to the list of places';

  @state()
  hasList = false;

  controller = new MapController(this);

  // MapLibre's stylesheet and the themes' control styles target `.maplibregl-*` from the page, so the map stays in light DOM.
  protected createRenderRoot() {
    return this;
  }

  // The bundle runs after the page is parsed, so a list placed after the map is already there.
  connectedCallback() {
    super.connectedCallback();
    this.hasList = this.listElement() !== null;
    if (!document.adoptedStyleSheets.includes(skipStyles)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, skipStyles];
  }

  private skip(e: Event) {
    e.preventDefault();
    this.listElement()?.focusList();
  }

  render() {
    return html`${this.hasList ? html`<a class="skip-link" href="#" @click=${this.skip}>${this.skipLabel}</a>` : nothing}<div class="map"></div>`;
  }

  private listElement() {
    return document.querySelector<MapFeatures>(`${brand.elementPrefix}-map-features`);
  }
}

define('map', MapElement);

type MapTag = Record<`${typeof brand.elementPrefix}-map`, MapElement>;

declare global {
  interface HTMLElementTagNameMap extends MapTag {}
}
