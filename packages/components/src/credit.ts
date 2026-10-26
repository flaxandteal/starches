import { brand } from '@starches/contracts';
import { LitElement, css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { safeUrl } from './bind.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { structure, token } from './styles.js';

/** The "built by" credit link; the boolean `hidden` attribute turns it off. */
export class Credit extends LitElement {
  static styles = [
    structure,
    css`
      :host([hidden]) { display: none; }
      :host { container-type: inline-size; }
      p { margin: 0; color: ${token('color.text.muted')}; font-size: ${token('font.size.sm')}; }
      a { color: ${token('color.text.link')}; }
      a:hover { color: ${token('color.text.link-hover')}; }
      a:visited { color: ${token('color.text.link-visited')}; }
    `,
  ];

  @property() accessor label: string = 'Built by';

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'credit');
  }

  render() {
    const name = brand.creditName;
    const url = safeUrl(brand.creditUrl);
    const layout = pageTemplate('credit');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { label: this.label, name, url });

    return html`<p part="credit">${this.label} <a part="link" href=${ifDefined(url)}>${name}</a></p>`;
  }
}

define('credit', Credit);

type CreditTag = Record<`${typeof brand.elementPrefix}-credit`, Credit>;

declare global {
  interface HTMLElementTagNameMap extends CreditTag {}
}
