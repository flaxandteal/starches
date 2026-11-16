import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { safeUrl } from '../../../utils/safe-url.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** The "built by" credit link; the boolean `hidden` attribute turns it off. */
export class Credit extends LitElement {
  static styles = [
    structure,
    css`
      :host([hidden]) {
        display: none;
      }

      p {
        margin: 0;
        font-size: ${token('font.size.sm')};
        color: ${token('color.text.muted')};
      }

      a {
        color: ${token('color.text.link')};
      }

      a:hover {
        color: ${token('color.text.link-hover')};
      }

      a:visited {
        color: ${token('color.text.link-visited')};
      }
    `,
  ];

  @property()
  label: string = 'Built by';

  protected layoutSheet = new LayoutSheet(this, 'credit');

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
