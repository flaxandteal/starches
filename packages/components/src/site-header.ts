import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { safeUrl } from './bind.js';
import type { PageLink } from './breadcrumbs.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout, rendersInLight } from './layout.js';
import { structure, token, tokenProperty } from './styles.js';

/** The site's banner: its name or logo linking home, and its main navigation from `links` (JSON) or the `nav` slot. */
export class SiteHeader extends LitElement {
  static styles = [
    structure,
    css`
      :host { container-type: inline-size; }
      header {
        ${tokenProperty('color.text.link')}: ${token('header.link')};
        background: ${token('header.background')}; color: ${token('header.text')};
        border-block-end: ${token('header.border-width')} solid ${token('header.border')};
      }
      div[part="bar"] {
        display: flex; flex-wrap: wrap; align-items: baseline; gap: ${token('space.sm')} ${token('space.lg')};
        box-sizing: border-box; max-inline-size: ${token('layout.content-max')}; margin-inline: auto;
        padding: ${token('header.padding')} ${token('space.md')};
      }
      a[part="home"] {
        margin-inline-end: auto; color: ${token('header.text')}; text-decoration: none;
        font-family: ${token('font.family.heading')}; font-size: ${token('font.size.lg')};
      }
      img { display: block; max-block-size: ${token('space.xxl')}; inline-size: auto; }
      ul { display: flex; flex-wrap: wrap; gap: ${token('space.md')}; margin: 0; padding: 0; list-style: none; }
      a { color: ${token('header.link')}; }
    `,
  ];

  @property() accessor name: string = '';
  @property() accessor href: string = '/';
  @property() accessor logo: string = '';
  @property({ attribute: 'logo-alt' }) accessor logoAlt: string = '';
  @property({ type: Array }) accessor links: PageLink[] = [];
  @property({ attribute: 'nav-label' }) accessor navLabel: string = 'Main';

  createRenderRoot() {
    return rendersInLight('site-header') ? this : super.createRenderRoot();
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'site-header');
  }

  render() {
    const logo = this.logo ? { src: safeUrl(this.logo), alt: this.logoAlt || this.name } : undefined;
    const layout = pageTemplate('site-header');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { name: this.name, href: this.href, logo, links: this.links, navLabel: this.navLabel });

    return html`<header part="header">
      <div part="bar">
        <a part="home" href=${ifDefined(safeUrl(this.href))}>${logo ? html`<img part="logo" src=${ifDefined(logo.src)} alt=${logo.alt}>` : this.name}</a>
        <slot name="nav">
          ${this.links.length > 0
            ? html`<nav part="nav" aria-label=${this.navLabel}>
                <ul>${this.links.map((link) => html`<li><a href=${ifDefined(link.url && safeUrl(link.url))}>${link.label}</a></li>`)}</ul>
              </nav>`
            : nothing}
        </slot>
      </div>
    </header>`;
  }
}

define('site-header', SiteHeader);

type SiteHeaderTag = Record<`${typeof brand.elementPrefix}-site-header`, SiteHeader>;

declare global {
  interface HTMLElementTagNameMap extends SiteHeaderTag {}
}
