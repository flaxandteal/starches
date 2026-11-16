import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import type { RenderedSection } from '@starches/templates/runtime';
import { OpenAllController } from '../../../controllers/open-all.js';
import { define } from '../../../utils/define.js';
import { renderHtml } from '../../../utils/field-values.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';
import '../nodegroup/nodegroup.js';

const groupTag = unsafeStatic(`${brand.elementPrefix}-nodegroup`);

/** A planned section: a `<section>` labelled by its `<h2>`, holding its groups and HTML blocks, with "Open all / Close all" when it has two groups or more. */
export class Section extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      h2 {
        margin: 0 0 ${token('space.sm')};
        color: ${token('color.text.default')};
      }

      [part='open-all'] {
        display: block;
        margin: 0 0 ${token('space.sm')} auto;
        padding: ${token('button.padding-block')} ${token('button.padding-inline')};
        border: 1px solid ${token('button.secondary.border')};
        border-radius: ${token('button.radius')};
        min-block-size: 1.5rem;
        font: inherit;
        font-weight: 700;
        color: ${token('button.secondary.text')};
        background: ${token('button.secondary.background')};
        cursor: pointer;
      }
    `,
  ];

  @property({ attribute: false })
  data: RenderedSection | undefined;

  private openAll = new OpenAllController(this);
  protected layoutSheet = new LayoutSheet(this, 'section');

  createRenderRoot() {
    return rendersInLight('section') ? this : super.createRenderRoot();
  }

  render() {
    const section = this.data;
    if (!section) return nothing;
    const layout = pageTemplate('section');
    if (layout && hasMarkup(layout)) return renderLayout(layout, section);
    const groupCount = section.blocks.filter((block) => block.type === 'group').length;

    return html`
      <section part="section" aria-labelledby="title">
        <h2 id="title" part="title">${section.title}</h2>
        ${groupCount > 1
          ? html`<button type="button" part="open-all" @click=${this.openAll.toggle}>${this.openAll.open ? 'Close all' : 'Open all'}</button>`
          : nothing}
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
