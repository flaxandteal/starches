import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { markdownToSafeHtml } from './utils/safe-html.js';
import { safeUrl } from './utils/safe-url.js';
import { define } from './utils/define.js';
import { adoptLayoutSheet } from './controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from './utils/page-template.js';
import { card } from './styles/card.js';
import { structure } from './styles/structure.js';

/** The map marker popup; `data` is the `popupFields` output with `description` as `excerpt`, plus `location`. */
export class MapPopup extends LitElement {
  static styles = [structure, card, css`article { padding: 0.8rem; }`];
  // MapLibre looks for a focusable child in the light DOM, so the popup moves focus in through the host.
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  @property({ attribute: false })
  data: Record<string, unknown> = {};

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'map-popup');
  }

  render() {
    const layout = pageTemplate('map-popup');
    if (layout && hasMarkup(layout)) return renderLayout(layout, this.data);
    const { title, url, excerpt } = this.data;
    const heading = String(title ?? '');
    const link = url ? safeUrl(String(url)) : undefined;
    const excerptHtml = unsafeHTML(markdownToSafeHtml(String(excerpt ?? '').trim()));

    return html`
      <article part="popup">
        <h3 part="title">${heading}</h3>
        <div part="excerpt">${excerptHtml}</div>
        <p><a part="link" href=${ifDefined(link)}>Open</a></p>
      </article>
    `;
  }
}

define('map-popup', MapPopup);

type MapPopupTag = Record<`${typeof brand.elementPrefix}-map-popup`, MapPopup>;

declare global {
  interface HTMLElementTagNameMap extends MapPopupTag {}
}
