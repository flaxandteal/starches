import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

const PLACEHOLDER = /(\{shown\}|\{total\})/;

/** Announces how many results are showing, in a polite live region that exists before the first count arrives. */
export class ResultCount extends LitElement {
  static styles = [
    structure,
    css`
      [role='status'] {
        font-size: ${token('font.size.base')};
        color: ${token('color.text.default')};
      }

      strong {
        font-weight: 700;
      }
    `,
  ];

  @property({ type: Number })
  shown: number | undefined;

  @property({ type: Number })
  total: number | undefined;

  @property({ type: Boolean })
  first: boolean = false;

  @property({ attribute: 'label-all' })
  labelAll: string = 'Showing all {shown} search results';

  @property({ attribute: 'label-first' })
  labelFirst: string = 'Showing first {shown} search results';

  @property({ attribute: 'label-first-of' })
  labelFirstOf: string = 'Showing first {shown} / {total} search results';

  protected layoutSheet = new LayoutSheet(this, 'result-count');

  render() {
    const layout = pageTemplate('result-count');
    const hasCount = this.shown !== undefined;
    const label = !this.first ? this.labelAll : this.total === undefined ? this.labelFirst : this.labelFirstOf;
    const numbers: Record<string, number | undefined> = { '{shown}': this.shown, '{total}': this.total };
    const parts = label.split(PLACEHOLDER);
    const text = hasCount ? label.replace(/\{shown\}|\{total\}/g, (name) => String(numbers[name])) : '';

    return html`
      <div role="status" part="count">
        ${layout && hasMarkup(layout)
          ? renderLayout(layout, { shown: this.shown, total: this.total, text })
          : hasCount
            ? parts.map((part) => (part in numbers ? html`<strong>${numbers[part]}</strong>` : part))
            : ''}
      </div>
    `;
  }
}

define('result-count', ResultCount);

type ResultCountTag = Record<`${typeof brand.elementPrefix}-result-count`, ResultCount>;

declare global {
  interface HTMLElementTagNameMap extends ResultCountTag {}
}
