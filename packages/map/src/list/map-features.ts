import { LitElement, css } from 'lit';
import { property } from 'lit/decorators.js';
import { html, unsafeStatic } from 'lit/static-html.js';
import { brand } from '@starches/contracts/runtime';
import { define, structure } from '@starches/components';
import { MapFeaturesController } from './map-features-controller.js';

// Re-exported so the bundle defines the count and list elements this one renders.
export { ResultCount } from '@starches/components/result-count';
export { ResultList } from '@starches/components/result-list';

/** The records in the map's current view as links, for people who cannot use the map; Enter on an entry selects it on the map, a second Enter follows its link. */
export class MapFeatures extends LitElement {
  static styles = [
    structure,
    css`
      h2:focus {
        outline: none;
      }
    `,
  ];

  @property({ attribute: false })
  ids: string[] = [];

  @property({ attribute: false })
  total = 0;

  @property({ attribute: false })
  load: (id: string) => Promise<Record<string, unknown>> = async () => ({});

  @property()
  heading = 'Places on the map';

  @property({ attribute: 'label-all' })
  labelAll = '{shown} places in this area';

  @property({ attribute: 'label-first-of' })
  labelFirstOf = 'First {shown} of {total} places in this area';

  private controller = new MapFeaturesController(this);
  private selected?: string;

  /** Moves focus to the heading, so the next Tab reaches the first entry. */
  focusList() {
    this.renderRoot.querySelector<HTMLElement>('h2')?.focus();
  }

  private onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    const item = e.composedPath().find((node): node is HTMLLIElement => node instanceof HTMLLIElement && !!node.dataset.id);
    if (!item || item.dataset.id === this.selected) return;
    e.preventDefault();
    this.selected = item.dataset.id;
    this.controller.select(this.selected!);
  }

  render() {
    const capped = this.ids.length < this.total;
    const count = unsafeStatic(`${brand.elementPrefix}-result-count`);
    const list = unsafeStatic(`${brand.elementPrefix}-result-list`);

    return html`
      <section aria-labelledby="heading">
        <h2 id="heading" tabindex="-1">${this.heading}</h2>
        <${count}
          .shown=${this.ids.length}
          .total=${this.total}
          ?first=${capped}
          label-all=${this.labelAll}
          label-first-of=${this.labelFirstOf}
        ></${count}>
        <${list} .ids=${this.ids} .load=${this.load} @keydown=${this.onKeydown}></${list}>
      </section>
    `;
  }
}

define('map-features', MapFeatures);

type MapFeaturesTag = Record<`${typeof brand.elementPrefix}-map-features`, MapFeatures>;

declare global {
  interface HTMLElementTagNameMap extends MapFeaturesTag {}
}
