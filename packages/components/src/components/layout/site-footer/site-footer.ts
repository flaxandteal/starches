import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { safeUrl } from '../../../utils/safe-url.js';
import type { PageLink } from '../breadcrumbs/breadcrumbs.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token, tokenProperty } from '../../../styles/token.js';
import '../credit/credit.js';

const creditTag = unsafeStatic(`${brand.elementPrefix}-credit`);

/** The site's footer: its links from `links` (JSON) or the `links` slot, and the credit in the `credit` slot. */
export class SiteFooter extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      footer {
        ${tokenProperty('color.text.muted')}: ${token('footer.text')};
        ${tokenProperty('color.text.link')}: ${token('footer.link')};
        ${tokenProperty('color.text.link-hover')}: ${token('footer.link')};
        ${tokenProperty('color.text.link-visited')}: ${token('footer.link')};
        border-block-start: ${token('footer.border-width')} solid ${token('footer.border')};
        font-size: ${token('font.size.sm')};
        color: ${token('footer.text')};
        background: ${token('footer.background')};
      }

      div[part="bar"] {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: ${token('space.lg')};
        box-sizing: border-box;
        max-inline-size: ${token('layout.content-max')};
        margin-inline: auto;
        padding: ${token('footer.padding')} ${token('space.md')};
      }

      ul {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.lg')};
        margin: 0;
        padding: 0;
        list-style: none;
      }

      a {
        color: ${token('footer.link')};
      }
    `,
  ];

  @property({ type: Array })
  links: PageLink[] = [];

  @property({ attribute: 'nav-label' })
  navLabel: string = 'Footer';

  protected layoutSheet = new LayoutSheet(this, 'site-footer');

  createRenderRoot() {
    return rendersInLight('site-footer') ? this : super.createRenderRoot();
  }

  render() {
    const layout = pageTemplate('site-footer');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { links: this.links, navLabel: this.navLabel });

    return html`<footer part="footer">
      <div part="bar">
        <slot name="links">
          ${this.links.length > 0
            ? html`<nav part="nav" aria-label=${this.navLabel}>
                <ul>${this.links.map((link) => html`<li><a href=${ifDefined(link.url && safeUrl(link.url))}>${link.label}</a></li>`)}</ul>
              </nav>`
            : nothing}
        </slot>
        <slot name="credit">${staticHtml`<${creditTag}></${creditTag}>`}</slot>
      </div>
    </footer>`;
  }
}

define('site-footer', SiteFooter);

type SiteFooterTag = Record<`${typeof brand.elementPrefix}-site-footer`, SiteFooter>;

declare global {
  interface HTMLElementTagNameMap extends SiteFooterTag {}
}
