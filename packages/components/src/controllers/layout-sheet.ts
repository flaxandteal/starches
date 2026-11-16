import type { LitElement, ReactiveController } from 'lit';
import { pageTemplate } from '../utils/page-template.js';

/** Adds the page template's sheet after the component's own static styles, or to the page for a light-DOM component; call after super.connectedCallback(). */
export function adoptLayoutSheet(el: LitElement, name: string): void {
  const sheet = pageTemplate(name)?.sheet;
  const root = el.renderRoot instanceof ShadowRoot ? el.renderRoot : document;
  if (sheet && !root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

/** Adopts the page template `name`'s sheet each time the host connects, after its own static styles. */
export class LayoutSheet implements ReactiveController {
  constructor(private host: LitElement, private name: string) {
    host.addController(this);
  }

  hostConnected(): void {
    adoptLayoutSheet(this.host, this.name);
  }
}
