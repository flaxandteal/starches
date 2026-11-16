import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { safeUrl } from '../../../utils/safe-url.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** A link in the page chrome: a breadcrumb, or a header or footer link. */
export interface PageLink {
  label: string;
  url?: string;
}

/** The page's place in the site, from the `trail` attribute (JSON); the last entry is the current page. */
export class Breadcrumbs extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      ol {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('breadcrumb.gap')};
        margin: 0;
        padding: 0;
        list-style: none;
        font-size: ${token('font.size.sm')};
        color: ${token('breadcrumb.text')};
      }

      a {
        color: ${token('breadcrumb.link')};
      }

      li + li::before {
        content: "/" / "";
        margin-inline-end: ${token('breadcrumb.gap')};
        color: ${token('breadcrumb.separator')};
      }
    `,
  ];

  @property()
  label: string = 'Breadcrumb';

  @property({ type: Array })
  trail: PageLink[] = [];

  protected layoutSheet = new LayoutSheet(this, 'breadcrumbs');

  createRenderRoot() {
    return rendersInLight('breadcrumbs') ? this : super.createRenderRoot();
  }

  render() {
    const earlier = this.trail.slice(0, -1);
    const current = this.trail.at(-1);
    const layout = pageTemplate('breadcrumbs');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { label: this.label, earlier, current });

    return html`<nav part="nav" aria-label=${this.label}>
      <ol part="list">
        ${earlier.map((link) => html`<li><a href=${ifDefined(link.url && safeUrl(link.url))}>${link.label}</a></li>`)}
        ${current ? html`<li aria-current="page">${current.label}</li>` : nothing}
      </ol>
    </nav>`;
  }
}

define('breadcrumbs', Breadcrumbs);

type BreadcrumbsTag = Record<`${typeof brand.elementPrefix}-breadcrumbs`, Breadcrumbs>;

declare global {
  interface HTMLElementTagNameMap extends BreadcrumbsTag {}
}
