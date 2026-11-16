import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html } from 'lit';
import { property } from 'lit/decorators.js';
import { define } from './utils/define.js';
import { adoptLayoutSheet } from './controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from './utils/page-template.js';
import { structure } from './styles/structure.js';
import { token } from './styles/token.js';

/** The first link on the page, shown only while focused, that moves focus to the main content; the target needs `tabindex="-1"` to take focus. */
export class SkipLink extends LitElement {
  static styles = [
    structure,
    css`
      a {
        display: inline-block; padding: ${token('space.sm')} ${token('space.md')};
        background: ${token('color.surface.default')}; color: ${token('color.text.link')};
        font-weight: 600;
      }
      a:not(:focus) {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
        overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
      }
    `,
  ];

  @property()
  target: string = 'main';
  @property()
  label: string = 'Skip to main content';

  createRenderRoot() {
    return rendersInLight('skip-link') ? this : super.createRenderRoot();
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'skip-link');
  }

  // A fragment link resolves against the page's <base href>, so with one it would leave the page; focus the target directly instead.
  private skip(event: Event): void {
    const target = document.getElementById(this.target);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  render() {
    const href = `#${this.target}`;
    const layout = pageTemplate('skip-link');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { href, label: this.label });

    return html`<a part="link" href=${href} @click=${this.skip}>${this.label}</a>`;
  }
}

define('skip-link', SkipLink);

type SkipLinkTag = Record<`${typeof brand.elementPrefix}-skip-link`, SkipLink>;

declare global {
  interface HTMLElementTagNameMap extends SkipLinkTag {}
}
