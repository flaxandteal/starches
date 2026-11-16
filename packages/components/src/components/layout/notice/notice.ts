import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** A status message with an optional slotted action (a button or link the page supplies); empty while `message` is unset. */
export class Notice extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      .notice {
        display: flex;
        flex-direction: column;
        gap: ${token('space.sm')};
        padding: ${token('space.sm')};
        border: 1px solid ${token('color.border.strong')};
        font-size: ${token('font.size.sm')};
        color: ${token('color.text.default')};
      }

      .notice:empty {
        display: none;
      }

      @container (min-width: 30rem) {
        .notice {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
        }
      }
    `,
  ];

  @property()
  message: string = '';

  protected layoutSheet = new LayoutSheet(this, 'notice');

  render() {
    const layout = pageTemplate('notice');
    const content = !this.message
      ? nothing
      : layout && hasMarkup(layout)
        ? renderLayout(layout, { message: this.message })
        : html`<span part="message">${this.message}</span><slot></slot>`;

    return html`<div class="notice" role="status" part="notice">${content}</div>`;
  }
}

define('notice', Notice);

type NoticeTag = Record<`${typeof brand.elementPrefix}-notice`, Notice>;

declare global {
  interface HTMLElementTagNameMap extends NoticeTag {}
}
