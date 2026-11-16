import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { safeUrl } from '../../../utils/safe-url.js';
import type { PageLink } from '../breadcrumbs/breadcrumbs.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token, tokenProperty } from '../../../styles/token.js';

const SEARCH_POSITIONS = ['start', 'center', 'end'];

/** The site's banner, in two rows. The top row has its name or logo linking home, and its main navigation from `links` (JSON) or the `nav` slot. The second row, shown when there is a `heading`, has the register's heading (the page's `h1`, or a link to `heading-href` from other pages) and the search: the `search` slot, or a form that searches at `search-href`. */
export class SiteHeader extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      div[part="top"] {
        ${tokenProperty('color.text.link')}: ${token('header.link')};
        border-block-end: ${token('header.border-width')} solid ${token('header.border')};
        color: ${token('header.text')};
        background: ${token('header.background')};
      }

      div[part="bar"],
      div[part="register"] {
        box-sizing: border-box;
        max-inline-size: ${token('layout.content-max')};
        margin-inline: auto;
        padding-inline: ${token('space.md')};
      }

      div[part="bar"] {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: ${token('space.sm')} ${token('space.lg')};
        padding-block: ${token('header.padding')};
      }

      a[part="home"] {
        margin-inline-end: auto;
        font-family: ${token('font.family.heading')};
        font-size: ${token('font.size.lg')};
        text-decoration: none;
        color: ${token('header.text')};
      }

      img {
        display: block;
        max-block-size: ${token('space.xxl')};
        inline-size: auto;
      }

      ul {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.md')};
        margin: 0;
        padding: 0;
        list-style: none;
      }

      div[part="bar"] a {
        color: ${token('header.link')};
      }

      div[part="lower"] {
        border-block-end: ${token('stroke.default')} solid ${token('color.border.default')};
        color: ${token('header.lower.text')};
        background: ${token('header.lower.background')};
      }

      div[part="register"] {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: ${token('space.md')};
        padding-block: ${token('space.lg')};
      }

      [part="heading"] {
        margin: 0;
        font-family: ${token('font.family.heading')};
        font-size: ${token('font.size.lg')};
        font-weight: normal;
        line-height: ${token('line-height.heading')};
      }

      h1[part="heading"] {
        font-size: ${token('font.size.xl')};
      }

      [part="heading"] a {
        text-decoration: none;
        color: inherit;
      }

      div[part="search"] {
        justify-self: start;
        inline-size: min(100%, 40rem);
      }

      form {
        display: flex;
        gap: ${token('space.sm')};
      }

      input {
        flex: 1;
        box-sizing: border-box;
        min-inline-size: 0;
        padding: ${token('space.sm')} ${token('space.md')};
        border: ${token('stroke.default')} solid ${token('color.border.control')};
        border-radius: ${token('radius.default')};
        font: inherit;
        color: ${token('color.text.default')};
        background: ${token('color.surface.card')};
      }

      button {
        padding: ${token('button.padding-block')} ${token('button.padding-inline')};
        border: ${token('stroke.default')} solid ${token('button.primary.background')};
        border-radius: ${token('button.radius')};
        font: inherit;
        color: ${token('button.primary.text')};
        background: ${token('button.primary.background')};
        cursor: pointer;
      }

      [part="heading"] a:hover {
        text-decoration: underline;
      }

      div[part="search"][data-position="center"] {
        justify-self: center;
      }

      div[part="search"][data-position="end"] {
        justify-self: end;
      }

      button:hover {
        border-color: ${token('button.primary.hover')};
        background: ${token('button.primary.hover')};
      }

      @container (min-width: 40rem) {
        h1[part="heading"] {
          font-size: ${token('font.size.xxl')};
        }
      }
    `,
  ];

  @property()
  name: string = '';

  @property()
  href: string = '/';

  @property()
  logo: string = '';

  @property({ attribute: 'logo-alt' })
  logoAlt: string = '';

  @property({ type: Array })
  links: PageLink[] = [];

  @property({ attribute: 'nav-label' })
  navLabel: string = 'Main';

  @property()
  heading: string = '';

  @property({ attribute: 'heading-href' })
  headingHref: string = '';

  @property({ attribute: 'search-href' })
  searchHref: string = '';

  @property({ attribute: 'search-position' })
  searchPosition: string = 'start';

  @property({ attribute: 'search-label' })
  searchLabel: string = 'Search the records';

  protected layoutSheet = new LayoutSheet(this, 'site-header');

  createRenderRoot() {
    return rendersInLight('site-header') ? this : super.createRenderRoot();
  }

  render() {
    const logo = this.logo ? { src: safeUrl(this.logo), alt: this.logoAlt || this.name } : undefined;
    const position = SEARCH_POSITIONS.includes(this.searchPosition) ? this.searchPosition : 'start';
    const headingHref = this.headingHref ? safeUrl(this.headingHref) : undefined;
    const searchHref = this.searchHref ? safeUrl(this.searchHref) : undefined;
    const layout = pageTemplate('site-header');
    if (layout && hasMarkup(layout)) {
      return renderLayout(layout, {
        name: this.name, href: this.href, logo, links: this.links, navLabel: this.navLabel,
        heading: this.heading, headingHref, searchHref, searchPosition: position, searchLabel: this.searchLabel,
      });
    }

    return html`<header part="header">
      <div part="top">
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
      </div>
      ${this.heading
        ? html`<div part="lower">
            <div part="register">
              ${headingHref
                ? html`<p part="heading"><a href=${headingHref}>${this.heading}</a></p>`
                : html`<h1 part="heading">${this.heading}</h1>`}
              <div part="search" data-position=${position}>
                <slot name="search">
                  ${searchHref
                    ? html`<form part="search-form" role="search" action=${searchHref} method="get">
                        <label class="sr-only" for="header-search">${this.searchLabel}</label>
                        <input id="header-search" type="search" name="searchTerm" placeholder=${this.searchLabel} autocomplete="off">
                        <button type="submit">Search</button>
                      </form>`
                    : nothing}
                </slot>
              </div>
            </div>
          </div>`
        : nothing}
    </header>`;
  }
}

define('site-header', SiteHeader);

type SiteHeaderTag = Record<`${typeof brand.elementPrefix}-site-header`, SiteHeader>;

declare global {
  interface HTMLElementTagNameMap extends SiteHeaderTag {}
}
