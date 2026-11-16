import { brand } from '@starches/contracts/runtime';
import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { adoptLayoutSheet } from './controllers/layout-sheet.js';
import { define } from './utils/define.js';
import { pageTemplate, renderLayout } from './utils/page-template.js';

/** The element class that renders only the page template `name`; experimental decorators are not allowed on a class expression, hence the declaration. */
function layoutOnlyElement(name: string): CustomElementConstructor {
  class LayoutOnly extends LitElement {
    @property({ attribute: false })
    data: Record<string, unknown> = {};

    connectedCallback(): void {
      super.connectedCallback();
      adoptLayoutSheet(this, name);
    }

    render() {
      const layout = pageTemplate(name);
      return layout ? renderLayout(layout, this.data) : null;
    }
  }
  return LayoutOnly;
}

/** Defines `<elementPrefix>-<name>` for each page template whose name has no component yet; it renders only that layout. */
export function definePageComponents(): void {
  if (typeof document === 'undefined') return;
  for (const template of document.querySelectorAll<HTMLTemplateElement>(`template[data-${brand.slug}]`)) {
    const name = template.getAttribute(`data-${brand.slug}`)!;
    define(name, layoutOnlyElement(name));
  }
}
