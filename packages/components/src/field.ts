import { brand } from '@starches/contracts/runtime';
import { callSwappable, siteInstance } from '@starches/core';
import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import DOMPurify from 'dompurify';
import type { Html } from '@starches/templates';
import type { RenderedField, Value } from '@starches/templates/runtime';
import { markdownToSafeHtml } from './utils/safe-html.js';
import { safeUrl } from './utils/safe-url.js';
import { define } from './utils/define.js';
import { adoptLayoutSheet } from './controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from './utils/page-template.js';
import { structure } from './styles/structure.js';
import { token } from './styles/token.js';

/** A planned HTML block, sanitised with DOMPurify. */
export function renderHtml(block: Html) {
  return unsafeHTML(DOMPurify.sanitize(block.html));
}

/** A value with a site handler as the text that `format:<handler>` returns; a missing or throwing handler keeps the raw text and emits `error`. */
export async function formatValue(value: Value): Promise<Value> {
  if (!value.handler) return value;
  const name = `format:${value.handler}`;
  const site = siteInstance();
  if (!site.has(name)) site.emit('error', new Error(`No ${name} provided; showing the raw value`));
  const text = await callSwappable(name, async (text: string, _tile: Record<string, string>) => text, value.text, value.tile ?? {});
  return { text: String(text), kind: 'text' };
}

export function hasHandlers(item: { values: Value[] }): boolean {
  return item.values.some((value) => value.handler);
}

/** A field or text item with its values through `formatValue`. */
export async function formatValues<T extends { values: Value[] }>(item: T): Promise<T> {
  return { ...item, values: await Promise.all(item.values.map((value) => formatValue(value))) };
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

  @property({ attribute: false })
  data: RenderedField | undefined;
  /** `data`, then `data` with its handler values formatted once they are. */
  @state()
  shown: RenderedField | undefined;

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'field');
  }

  willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('data')) return;
    const field = this.data;
    this.shown = field;
    if (field && hasHandlers(field)) {
      formatValues(field).then((formatted) => {
        if (this.data === field) this.shown = formatted;
      });
    }
  }

  render() {
    const field = this.shown;
    return field ? html`<dl part="list">${renderField(field)}</dl>` : nothing;
  }
}

define('field', Field);

type FieldTag = Record<`${typeof brand.elementPrefix}-field`, Field>;

declare global {
  interface HTMLElementTagNameMap extends FieldTag {}
}
