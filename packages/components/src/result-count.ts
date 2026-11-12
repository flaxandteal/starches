import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { structure, token } from './styles.js';

const PLACEHOLDER = /(\{shown\}|\{total\})/;

/** Announces how many results are showing, in a polite live region that exists before the first count arrives. */
export class ResultCount extends LitElement {
  static styles = [
    structure,
    css`
      [role='status'] { color: ${token('color.text.default')}; font-size: ${token('font.size.base')}; }
      strong { font-weight: 700; }
    `,
  ];

  @property({ type: Number }) accessor shown: number | undefined;
  @property({ type: Number }) accessor total: number | undefined;
  @property({ type: Boolean }) accessor first: boolean = false;
  @property({ attribute: 'label-all' }) accessor labelAll: string = 'Showing all {shown} search results';
  @property({ attribute: 'label-first' }) accessor labelFirst: string = 'Showing first {shown} search results';
  @property({ attribute: 'label-first-of' }) accessor labelFirstOf: string = 'Showing first {shown} / {total} search results';

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'result-count');
  }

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
