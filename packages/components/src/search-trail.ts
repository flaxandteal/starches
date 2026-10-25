import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { recordContext } from './context.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { structure, token } from './styles.js';

/** The search that led to the record (term, filters, map area) with a link back to it. */
export class SearchTrail extends LitElement {
  static properties = {
    label: {},
    backLabel: { attribute: 'back-label' },
    searchLabel: { attribute: 'search-label' },
    areaLabel: { attribute: 'area-label' },
  };
  static styles = [
    structure,
    css`
      :host { container-type: inline-size; }
      nav { display: flex; flex-wrap: wrap; align-items: center; gap: ${token('space.md')}; color: ${token('color.text.default')}; }
      ul { display: flex; flex-wrap: wrap; gap: ${token('space.md')}; margin: 0; padding: 0; list-style: none; }
      a { display: inline-block; box-sizing: border-box; min-block-size: 1.5rem; min-inline-size: 1.5rem; padding: ${token('space.sm')}; color: ${token('color.text.link')}; }
      a:hover { color: ${token('color.text.link-hover')}; }
      a:visited { color: ${token('color.text.link-visited')}; }
    `,
  ];

  declare label: string;
  declare backLabel: string;
  declare searchLabel: string;
  declare areaLabel: string;
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });

  constructor() {
    super();
    this.label = 'Search trail';
    this.backLabel = 'Return to search';
    this.searchLabel = 'Search';
    this.areaLabel = 'Area: Map selection applied';
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'search-trail');
  }

  // The slotted link is the template's own; the component only gives it its target.
  updated(): void {
    const backHref = this.record.value?.navigation?.trail.backHref;
    const link = this.querySelector<HTMLAnchorElement>(':scope > a[slot="back"]');
    if (link && backHref) link.href = backHref;
  }

  render() {
    const trail = this.record.value?.navigation?.trail;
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
