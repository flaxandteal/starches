import { Task } from '@lit/task';
import { brand } from '@starches/contracts/runtime';
import { loadFilterLabels, loadManifest } from '@starches/core/page';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { MultiStoreController } from '@nanostores/lit';
import { searchStore, setFilter } from '@starches/pagefind/store';
import { define } from '../../../utils/define.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

const ALL = 'All';

/** The search filters, one group open at a time, each value with its build-time label and result count, and the chosen values as removable chips. */
export class SearchFilters extends LitElement {
  static styles = [
    structure,
    css`
      [part='names'],
      [part='active'] {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.sm')};
        margin: 0;
        padding: 0;
        list-style: none;
      }

      button {
        min-block-size: 1.5rem;
        min-inline-size: 1.5rem;
      }

      fieldset {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.sm')};
        margin: 0;
        padding: ${token('space.sm')} 0;
        border: 0;
      }

      fieldset[hidden] {
        display: none;
      }

      [part='chip'] {
        display: flex;
        align-items: center;
        gap: ${token('space.xs')};
      }
    `,
  ];

  /** Display names of the filters, by filter name; a filter without one is shown capitalised. */
  @property({ type: Object })
  labels: Record<string, string> = {};

  @property({ attribute: 'label-all' })
  labelAll: string = ALL;

  @property({ attribute: 'label-group' })
  labelGroup: string = 'Filter results by {name}';

  @property({ attribute: 'label-active' })
  labelActive: string = 'Active filters';

  @property({ attribute: 'label-remove' })
  labelRemove: string = 'Remove {value}';

  @state()
  private open: string | undefined;

  private store = new MultiStoreController(this, [searchStore.available, searchStore.filters, searchStore.total]);
  private valueLabels = new Task(this, {
    task: async () => loadFilterLabels(await loadManifest()),
    args: () => [],
  });

  render() {
    const [available, selected, total] = this.store.values;
    const valueLabels = this.valueLabels.value ?? {};
    const nameOf = (name: string) => this.labels[name] || name.charAt(0).toUpperCase() + name.slice(1);
    const labelOf = (name: string, value: string) => valueLabels[name]?.[value] || value;
    const names = Object.keys(available);
    const open = this.open ?? names[0];
    const groups = names.map((name) => ({
      name,
      label: nameOf(name),
      chosen: selected[name]?.[0] ?? ALL,
      values: [
        { value: ALL, label: this.labelAll, count: total ?? 0 },
        ...Object.entries(available[name])
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([value, count]) => ({ value, label: labelOf(name, value), count })),
      ],
    }));
    const active = Object.entries(selected).flatMap(([name, values]) => values.map((value) => ({ name, label: labelOf(name, value) })));

    return html`
      <div part="names">
        ${groups.map(({ name, label }) => html`
          <button type="button" part="name" aria-expanded=${name === open ? 'true' : 'false'} aria-controls="group-${name}" @click=${() => { this.open = name; }}>${label}</button>
        `)}
      </div>
      ${groups.map(({ name, label, chosen, values }) => html`
        <fieldset id="group-${name}" part="group" ?hidden=${name !== open}>
          <legend class="sr-only">${this.labelGroup.replace('{name}', label)}</legend>
          ${values.map(({ value, label, count }) => html`
            <label part="value">
              <input type="radio" name=${name} .checked=${live(value === chosen)} @change=${() => setFilter(name, value === ALL ? undefined : value)}>
              ${label} (${count})
            </label>
          `)}
        </fieldset>
      `)}
      ${active.length
        ? html`<ul part="active" aria-label=${this.labelActive}>
            ${active.map(({ name, label }) => html`
              <li part="chip">${label}<button type="button" part="remove" aria-label=${this.labelRemove.replace('{value}', label)} @click=${() => setFilter(name, undefined)}>×</button></li>
            `)}
          </ul>`
        : nothing}
    `;
  }
}

define('search-filters', SearchFilters);

type SearchFiltersTag = Record<`${typeof brand.elementPrefix}-search-filters`, SearchFilters>;

declare global {
  interface HTMLElementTagNameMap extends SearchFiltersTag {}
}
