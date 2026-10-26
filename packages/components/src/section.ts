import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import type { RenderedSection } from '@starches/templates/runtime/render-plan.js';
import { define } from './define.js';
import { renderHtml } from './field.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout, rendersInLight } from './layout.js';
import { structure, token } from './styles.js';
import './nodegroup.js';

const groupTag = unsafeStatic(`${brand.elementPrefix}-nodegroup`);

/** A planned section: a `<section>` labelled by its `<h2>`, holding its groups and HTML blocks. */
export class Section extends LitElement {
  static styles = [
    structure,
    css`
      :host { container-type: inline-size; }
      h2 { margin: 0 0 ${token('space.sm')}; color: ${token('color.text.default')}; }
    `,
  ];

  @property({ attribute: false }) accessor data: RenderedSection | undefined;

  createRenderRoot() {
    return rendersInLight('section') ? this : super.createRenderRoot();
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'section');
  }

  render() {
    const section = this.data;
    if (!section) return nothing;
    const layout = pageTemplate('section');
    if (layout && hasMarkup(layout)) return renderLayout(layout, section);

    return html`
      <section part="section" aria-labelledby="title">
        <h2 id="title" part="title">${section.title}</h2>
        ${section.blocks.map((block) => (block.type === 'group' ? staticHtml`<${groupTag} .data=${block}></${groupTag}>` : renderHtml(block)))}
      </section>
    `;
  }
}

define('section', Section);

type SectionTag = Record<`${typeof brand.elementPrefix}-section`, Section>;

declare global {
  interface HTMLElementTagNameMap extends SectionTag {}
}
