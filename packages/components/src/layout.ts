import { brand } from '@starches/contracts/runtime';
import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { bind } from './bind.js';
import { define } from './define.js';

export interface PageTemplate {
  content: DocumentFragment;
  sheet?: CSSStyleSheet;
}

const cache = new WeakMap<HTMLTemplateElement, PageTemplate>();

/** Finds the page's <template data-<slug>="name"> and splits its <style> into a constructable sheet, so a strict CSP allows it. */
export function pageTemplate(name: string): PageTemplate | undefined {
  const template = document.querySelector<HTMLTemplateElement>(`template[data-${brand.slug}="${CSS.escape(name)}"]`);
  if (!template) return undefined;
  let found = cache.get(template);
  if (!found) {
    const content = template.content.cloneNode(true) as DocumentFragment;
    const styles = [...content.querySelectorAll('style')];
    found = { content };
    if (styles.length > 0) {
      found.sheet = new CSSStyleSheet();
      found.sheet.replaceSync(styles.map(style => style.textContent).join('\n'));
    }
    for (const style of styles) style.remove();
    cache.set(template, found);
  }
  return found;
}

/** False for a template holding only a <style> (and whitespace), which restyles a component's default markup. */
export function hasMarkup(template: PageTemplate): boolean {
  return [...template.content.childNodes].some(node => node instanceof Element || node.textContent?.trim());
}

/** True when the template's outer element has `data-light-dom`: the component then renders in the page's DOM, where the page's own stylesheets reach it. */
export function rendersInLight(name: string): boolean {
  const content = pageTemplate(name)?.content;
  return !!content && [...content.children].some((child) => child.hasAttribute('data-light-dom'));
}

/** A fresh copy of the template's markup with data bound in. */
export function renderLayout(template: PageTemplate, data: unknown): DocumentFragment {
  const fragment = template.content.cloneNode(true) as DocumentFragment;
  bind(fragment, data);
  return fragment;
}

/** Adds the page template's sheet after the component's own static styles, or to the page for a light-DOM component; call after super.connectedCallback(). */
export function adoptLayoutSheet(el: LitElement, name: string): void {
  const sheet = pageTemplate(name)?.sheet;
  const root = el.renderRoot instanceof ShadowRoot ? el.renderRoot : document;
  if (sheet && !root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

/** The element class that renders only the page template `name`; one function call per class, because esbuild shares a lowered private field across classes made in one loop. */
function layoutOnlyElement(name: string): CustomElementConstructor {
  return class extends LitElement {
    @property({ attribute: false }) accessor data: Record<string, unknown> = {};

    connectedCallback(): void {
      super.connectedCallback();
      adoptLayoutSheet(this, name);
    }

    render() {
      const layout = pageTemplate(name);
      return layout ? renderLayout(layout, this.data) : null;
    }
  };
}

/** Defines `<elementPrefix>-<name>` for each page template whose name has no component yet; it renders only that layout. */
export function definePageComponents(): void {
  if (typeof document === 'undefined') return;
  for (const template of document.querySelectorAll<HTMLTemplateElement>(`template[data-${brand.slug}]`)) {
    const name = template.getAttribute(`data-${brand.slug}`)!;
    define(name, layoutOnlyElement(name));
  }
}
