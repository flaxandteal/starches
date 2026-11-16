import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { StoreController } from '@nanostores/lit';
import { searchStore } from '@starches/pagefind/store';
import { define } from '../../../utils/define.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** The search box: what is typed becomes the search store's term, Escape and Clear empty it. */
export class SearchInput extends LitElement {
  static styles = [
    structure,
    css`
      form {
        display: flex;
        align-items: center;
        gap: ${token('space.sm')};
      }

      input {
        flex: 1;
        box-sizing: border-box;
        padding: ${token('space.sm')};
        border: ${token('stroke.default')} solid ${token('color.border.default')};
        font: inherit;
        color: ${token('color.text.default')};
      }
    `,
  ];

  @property()
  label: string = 'Search this site';

  @property({ attribute: 'clear-label' })
  clearLabel: string = 'Clear';

  private term = new StoreController(this, searchStore.term);

  private onInput(e: Event) {
    searchStore.term.set((e.target as HTMLInputElement).value);
  }

  private onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') searchStore.term.set('');
    if (e.key === 'Enter') e.preventDefault();
  }

  private onClear() {
    searchStore.term.set('');
  }

  render() {
    const term = this.term.value;

    return html`
      <form role="search" aria-label=${this.label} part="form" @submit=${(e: Event) => e.preventDefault()}>
        <label class="sr-only" for="input">${this.label}</label>
        <input id="input" part="input" autocapitalize="none" enterkeyhint="search" .value=${live(term)} @input=${this.onInput} @keydown=${this.onKeydown}>
        ${term ? html`<button type="button" part="clear" @click=${this.onClear}>${this.clearLabel}</button>` : nothing}
      </form>
    `;
  }
}

define('search-input', SearchInput);

type SearchInputTag = Record<`${typeof brand.elementPrefix}-search-input`, SearchInput>;

declare global {
  interface HTMLElementTagNameMap extends SearchInputTag {}
}
