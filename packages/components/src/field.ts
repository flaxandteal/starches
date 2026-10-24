import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import DOMPurify from 'dompurify';
import type { Html } from '@starches/templates/ast.js';
import type { RenderedField, Value } from '@starches/templates/runtime/render-plan.js';
import { markdownToSafeHtml, safeUrl } from './bind.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { structure, token } from './styles.js';

/** A planned HTML block, sanitised with DOMPurify. */
export function renderHtml(block: Html) {
  return unsafeHTML(DOMPurify.sanitize(block.html));
}

/** One value by its kind; a link whose address fails `safeUrl` shows as plain text. */
export function renderValue(value: Value) {
  if (value.kind === 'date') return html`<time datetime=${value.text}>${value.text}</time>`;
  if (value.kind === 'markdown') return unsafeHTML(markdownToSafeHtml(value.text));
  if (value.kind === 'link') {
    const href = safeUrl(value.href ?? value.text);
    return href ? html`<a href=${href}>${value.text}</a>` : value.text;
  }
  return value.text;
}

/** The `<dt>` and `<dd>`s of a field, to sit inside a `<dl>`; a `field.html` page template replaces them. */
export function renderField(field: RenderedField) {
  const layout = pageTemplate('field');
  if (layout && hasMarkup(layout)) return renderLayout(layout, field);
  return html`
    <div part="field">
      <dt part="label">${field.label}</dt>
      ${field.values.map((value) => html`<dd part="value">${renderValue(value)}</dd>`)}
    </div>
  `;
}

/** One planned field as its own definition list: the label, then each value. */
export class Field extends LitElement {
  static properties = { data: { attribute: false } };
  static styles = [
    structure,
    css`
      :host { container-type: inline-size; }
      dl { margin: 0; color: ${token('color.text.default')}; }
      dt { font-weight: 700; }
      dd { margin: 0; }
      a { color: ${token('color.text.link')}; }
      a:hover { color: ${token('color.text.link-hover')}; }
      a:visited { color: ${token('color.text.link-visited')}; }
    `,
  ];

  declare data?: RenderedField;

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'field');
  }

  render() {
    const field = this.data;
    return field ? html`<dl part="list">${renderField(field)}</dl>` : nothing;
  }
}

define('field', Field);

type FieldTag = Record<`${typeof brand.elementPrefix}-field`, Field>;

declare global {
  interface HTMLElementTagNameMap extends FieldTag {}
}
