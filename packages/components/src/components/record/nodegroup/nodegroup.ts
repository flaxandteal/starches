import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import type { RenderedField, RenderedGroup, RenderedItem } from '@starches/templates/runtime';
import { define } from '../../../utils/define.js';
import { formatValues, hasHandlers, renderField, renderHtml, renderValue } from '../../../utils/field-values.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout, rendersInLight } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';
import '../accordion/accordion.js';

const accordionTag = unsafeStatic(`${brand.elementPrefix}-accordion`);

/** A row's items in order: consecutive fields share one `<dl>`, since only `<dt>` and `<dd>` may sit inside it. */
function renderRow(row: RenderedItem[]) {
  const parts = [];
  let fields: RenderedField[] = [];
  const flush = () => {
    if (fields.length === 0) return;
    parts.push(html`<dl part="row">${fields.map(renderField)}</dl>`);
    fields = [];
  };
  for (const item of row) {
    if (item.type === 'field') {
      fields.push(item);
      continue;
    }
    flush();
    parts.push(item.type === 'text' ? html`<p part="text">${item.values.map(renderValue)}</p>` : renderHtml(item));
  }
  flush();
  return parts;
}

function groupHasHandlers(group: RenderedGroup): boolean {
  return group.rows.some((row) => row.some((item) => item.type !== 'html' && hasHandlers(item)));
}

async function formatGroup(group: RenderedGroup): Promise<RenderedGroup> {
  const rows = await Promise.all(group.rows.map((row) => Promise.all(row.map((item) => (item.type === 'html' ? item : formatValues(item))))));
  return { ...group, rows };
}

/** A planned group as an open accordion: an `<h3>` with its decorative icon as the summary, then each row. */
export class Nodegroup extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      h3 {
        margin: 0;
        font-family: ${token('font.family.heading')};
        font-size: ${token('font.size.lg')};
        font-weight: 400;
      }

      dl,
      p {
        margin: 0 0 ${token('space.sm')};
        color: ${token('color.text.default')};
      }

      dt {
        font-size: ${token('font.size.sm')};
        color: ${token('color.text.muted')};
      }

      dd {
        margin: 0;
      }

      a {
        color: ${token('color.text.link')};
      }

      dl:last-child,
      p:last-child {
        margin-block-end: 0;
      }

      a:hover {
        color: ${token('color.text.link-hover')};
      }

      a:visited {
        color: ${token('color.text.link-visited')};
      }

      @container (min-width: 40rem) {
        dl {
          display: grid;
          grid-template-columns: 1fr 2fr;
          column-gap: ${token('space.sm')};
        }

        dl > div {
          display: contents;
        }
      }
    `,
  ];

  @property({ attribute: false })
  data: RenderedGroup | undefined;

  /** `data`, then `data` with its handler values formatted once they are. */
  @state()
  shown: RenderedGroup | undefined;

  protected layoutSheet = new LayoutSheet(this, 'nodegroup');

  createRenderRoot() {
    return rendersInLight('nodegroup') ? this : super.createRenderRoot();
  }

  willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('data')) return;
    const group = this.data;
    this.shown = group;
    if (group && groupHasHandlers(group)) {
      formatGroup(group).then((formatted) => {
        if (this.data === group) this.shown = formatted;
      });
    }
  }

  render() {
    const group = this.shown;
    if (!group) return nothing;
    const layout = pageTemplate('nodegroup');
    if (layout && hasMarkup(layout)) {
      return renderLayout(layout, { title: group.title, icon: group.icon, rows: group.rows.map((items) => ({ items })) });
    }

    return staticHtml`
      <${accordionTag} open>
        <h3 slot="summary" part="title">
          ${group.icon ? html`<span part="icon" class="icon ${group.icon}" aria-hidden="true"></span>` : nothing}
          ${group.title}
        </h3>
        ${group.rows.map(renderRow)}
      </${accordionTag}>
    `;
  }
}

define('nodegroup', Nodegroup);

type NodegroupTag = Record<`${typeof brand.elementPrefix}-nodegroup`, Nodegroup>;

declare global {
  interface HTMLElementTagNameMap extends NodegroupTag {}
}
