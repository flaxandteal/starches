import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** The page's title and lead, with an `actions` slot for its buttons. */
export class PageHeader extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      :host([hidden]) {
        display: none;
      }

      div[part="header"] {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: ${token('space.lg')};
        padding: ${token('page-header.padding')} ${token('page-header.padding-inline')};
        border-inline-start: ${token('page-header.border-width')} solid ${token('page-header.border')};
        border-radius: ${token('radius.default')};
        color: ${token('page-header.text')};
        background: ${token('page-header.background')};
      }

      div[part="text"] {
        flex: 1 1 20rem;
      }

      h1 {
        margin: 0;
        font-family: ${token('font.family.heading')};
        font-size: ${token('font.size.xxl')};
        line-height: ${token('line-height.heading')};
      }

      p {
        max-inline-size: 60ch;
        margin: ${token('space.sm')} 0 0;
        color: ${token('page-header.lead')};
      }

      slot {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.sm')};
      }

      @container (min-width: 40rem) {
        h1 {
          font-size: ${token('font.size.xxxl')};
        }
      }
    `,
  ];

  @property()
  heading: string = '';

  @property()
  lead: string = '';

  protected layoutSheet = new LayoutSheet(this, 'page-header');

  createRenderRoot() {
    return rendersInLight('page-header') ? this : super.createRenderRoot();
  }

  render() {
    const layout = pageTemplate('page-header');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { heading: this.heading, lead: this.lead });

    return html`<div part="header">
      <div part="text">
        <h1 part="heading">${this.heading}</h1>
        ${this.lead ? html`<p part="lead">${this.lead}</p>` : nothing}
      </div>
      <slot name="actions"></slot>
    </div>`;
  }
}

define('page-header', PageHeader);

type PageHeaderTag = Record<`${typeof brand.elementPrefix}-page-header`, PageHeader>;

declare global {
  interface HTMLElementTagNameMap extends PageHeaderTag {}
}
