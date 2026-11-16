import { consume } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** The search that led to the record (term, filters, map area) with a link back to it. */
export class SearchTrail extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      nav {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: ${token('space.md')};
        color: ${token('color.text.default')};
      }

      a {
        display: inline-block;
        box-sizing: border-box;
        min-block-size: 1.5rem;
        min-inline-size: 1.5rem;
        padding: ${token('space.sm')};
        color: ${token('color.text.link')};
      }

      ul {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.md')};
        margin: 0;
        padding: 0;
        list-style: none;
      }

      a:hover {
        color: ${token('color.text.link-hover')};
      }

      a:visited {
        color: ${token('color.text.link-visited')};
      }
    `,
  ];

  @property()
  label: string = 'Search trail';

  @property({ attribute: 'back-label' })
  backLabel: string = 'Return to search';

  @property({ attribute: 'search-label' })
  searchLabel: string = 'Search';

  @property({ attribute: 'area-label' })
  areaLabel: string = 'Area: Map selection applied';

  @consume({ context: recordContext, subscribe: true })
  @state()
  record?: AssetRecord;

  protected layoutSheet = new LayoutSheet(this, 'search-trail');

  // The slotted link is the template's own; the component only gives it its target.
  updated(): void {
    const backHref = this.record?.navigation?.trail.backHref;
    const link = this.querySelector<HTMLAnchorElement>(':scope > a[slot="back"]');
    if (link && backHref) link.href = backHref;
  }

  render() {
    const trail = this.record?.navigation?.trail;
    if (!trail) return nothing;
    const filters = Object.entries(trail.filters).filter(([, values]) => values.length > 0);
    const layout = pageTemplate('search-trail');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { term: trail.term, filters: filters.map(([name, values]) => ({ name, values: values.join(', ') })), area: trail.area, backHref: trail.backHref });

    return html`<nav aria-label=${this.label} part="trail">
      <slot name="back"><a part="back" href=${trail.backHref}>${this.backLabel}</a></slot>
      ${trail.term || filters.length > 0 || trail.area
        ? html`<ul part="list">
            ${trail.term ? html`<li>${this.searchLabel}: ${trail.term}</li>` : nothing}
            ${filters.map(([name, values]) => html`<li>${name.charAt(0).toUpperCase() + name.slice(1)}: ${values.join(', ')}</li>`)}
            ${trail.area ? html`<li>${this.areaLabel}</li>` : nothing}
          </ul>`
        : nothing}
    </nav>`;
  }
}

define('search-trail', SearchTrail);

type SearchTrailTag = Record<`${typeof brand.elementPrefix}-search-trail`, SearchTrail>;

declare global {
  interface HTMLElementTagNameMap extends SearchTrailTag {}
}
