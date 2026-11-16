import { callSwappable, siteInstance } from '@starches/core';
import { html } from 'lit';
import type { Html } from '@starches/templates';
import type { RenderedField, Value } from '@starches/templates/runtime';
import { markdownHtml, sanitisedHtml } from './markdown.js';
import { safeUrl } from './safe-url.js';
import { hasMarkup, pageTemplate, renderLayout } from './page-template.js';

/** A planned HTML block, sanitised with DOMPurify. */
export function renderHtml(block: Html) {
  return sanitisedHtml(block.html);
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
  if (value.kind === 'markdown') return markdownHtml(value.text);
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
