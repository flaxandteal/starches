import DOMPurify from 'dompurify';
import { marked } from 'marked';

const URL_ATTRIBUTES = ['href', 'src', 'action', 'formaction'];
const SAFE_SCHEME = /^(https?|mailto):/i;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Returns the URL if it is http(s), mailto or relative, else undefined. */
export function safeUrl(value: string): string | undefined {
  // Browsers ignore whitespace and control characters inside a scheme ("java\nscript:").
  const compact = value.replace(/[\u0000- ]/g, '');
  if (ANY_SCHEME.test(compact) && !SAFE_SCHEME.test(compact)) return undefined;
  return value;
}

function lookup(scope: unknown, key: string): unknown {
  if (key === '.') return scope;
  let value = scope;
  for (const part of key.split('.')) {
    if (value === null || typeof value !== 'object') return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function text(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

function bindEach(el: Element, scope: unknown): void {
  const items = lookup(scope, el.getAttribute('data-each') ?? '');
  if (Array.isArray(items)) {
    for (const item of items) {
      const copy = el.cloneNode(true) as Element;
      copy.removeAttribute('data-each');
      const holder = document.createDocumentFragment();
      holder.append(copy);
      bind(holder, item as Record<string, unknown>);
      el.before(holder);
    }
  }
  el.remove();
}

function bindElement(el: Element, scope: unknown): void {
  const ifKey = el.getAttribute('data-if');
  if (ifKey !== null && isEmpty(lookup(scope, ifKey))) {
    el.remove();
    return;
  }
  const markdownKey = el.getAttribute('data-markdown');
  if (markdownKey !== null) {
    const source = text(lookup(scope, markdownKey));
    el.innerHTML = markdownToSafeHtml(source);
  }
  const fieldKey = el.getAttribute('data-field');
  if (fieldKey === null) return;
  const value = lookup(scope, fieldKey);
  if (el.hasAttribute('data-pass')) {
    (el as Element & { data?: unknown }).data = value;
    return;
  }
  const attribute = el.getAttribute('data-attr');
  if (attribute === null) {
    el.textContent = text(value);
    return;
  }
  if (isEmpty(value)) return;
  const attributeValue = text(value);
  if (URL_ATTRIBUTES.includes(attribute.toLowerCase()) && safeUrl(attributeValue) === undefined) return;
  el.setAttribute(attribute, attributeValue);
}

function inEach(el: Element | null, root: ParentNode): boolean {
  const each = el?.closest('[data-each]');
  return !!each && root.contains(each);
}

/** Markdown rendered to HTML and sanitised with DOMPurify. */
export function markdownToSafeHtml(source: string): string {
  return DOMPurify.sanitize(marked.parse(source, { async: false }));
}

/** Fills plain HTML from data through data-field, data-attr, data-pass, data-each, data-if and data-markdown. */
export function bind(root: ParentNode, data: unknown): void {
  // Collect before changing anything: each clone is bound to its own item, not to the outer data.
  const each = [...root.querySelectorAll('[data-each]')].filter(el => !inEach(el.parentElement, root));
  const plain = [...root.querySelectorAll('[data-if],[data-field],[data-markdown]')].filter(el => !inEach(el, root));
  for (const el of plain) bindElement(el, data);
  for (const el of each) bindEach(el, data);
}
