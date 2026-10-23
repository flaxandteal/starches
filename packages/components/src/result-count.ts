import { LitElement, css, html } from 'lit';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { structure, token } from './styles.js';

const PLACEHOLDER = /(\{shown\}|\{total\})/;

/** Announces how many results are showing, in a polite live region that exists before the first count arrives. */
export class ResultCount extends LitElement {
  static properties = {
    shown: { type: Number },
    total: { type: Number },
    first: { type: Boolean },
    labelAll: { attribute: 'label-all' },
    labelFirst: { attribute: 'label-first' },
    labelFirstOf: { attribute: 'label-first-of' },
  };
  static styles = [
    structure,
    css`
      [role='status'] { color: ${token('color.text.default')}; font-size: ${token('font.size.base')}; }
      strong { font-weight: 700; }
    `,
  ];

  declare shown?: number;
  declare total?: number;
  declare first: boolean;
  declare labelAll: string;
  declare labelFirst: string;
  declare labelFirstOf: string;

  constructor() {
    super();
    this.first = false;
    this.labelAll = 'Showing all {shown} search results';
    this.labelFirst = 'Showing first {shown} search results';
    this.labelFirstOf = 'Showing first {shown} / {total} search results';
  }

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
