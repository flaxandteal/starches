import type { LitElement, ReactiveController } from 'lit';
import { pageTemplate } from '../utils/page-template.js';

/** Adopts the page template `name`'s sheet each time the host connects: after its own static styles, or into the page for a light-DOM component. */
export class LayoutSheet implements ReactiveController {
  constructor(private host: LitElement, private name: string) {
    host.addController(this);
  }

  hostConnected(): void {
    const sheet = pageTemplate(this.name)?.sheet;
    const root = this.host.renderRoot instanceof ShadowRoot ? this.host.renderRoot : document;
    if (sheet && !root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }
}
