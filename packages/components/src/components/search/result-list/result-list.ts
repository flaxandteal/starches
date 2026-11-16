import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { MultiStoreController } from '@nanostores/lit';
import { resultIds, searchStore } from '@starches/pagefind/store';
import { repeat } from 'lit/directives/repeat.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { LazyCards } from '../../../controllers/lazy-cards.js';
import { Motion } from '../../../controllers/motion.js';
import { SelectedInView } from '../../../controllers/selected-in-view.js';
import { define } from '../../../utils/define.js';
import '../result-card/result-card.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

export type CardData = Record<string, unknown>;

/** Ordered list of result cards for `ids`; each card's data comes from `load(id)` only once it is in view. `focusId` focuses that result's link; `selectedId` marks its card and keeps it in view, and a `deselect` event says it has left `ids`. With `search`, `ids`, `selectedId` and `focusId` come from the search store. */
export class ResultList extends LitElement {
  static styles = [
    structure,
    css`
      ol {
        display: flex;
        position: relative;
        flex-direction: column;
        gap: ${token('card.gap')};
        margin: 0;
        padding: 0;
        list-style: none;
      }

      li {
        min-height: 6rem;
      }

      li[data-pending] {
        border: 1px solid ${token('card.border')};
        border-radius: ${token('card.radius')};
      }

      li[aria-current] {
        border-radius: ${token('card.radius')};
        outline: 3px solid ${token('color.border.strong')};
        outline-offset: -3px;
      }

      li[data-leaving] {
        position: absolute;
        margin: 0;
        pointer-events: none;
      }
    `,
  ];

  @property({ attribute: false })
  ids: string[] = [];

  @property({ attribute: false })
  load: (id: string) => Promise<CardData> = async () => ({});

  @property({ attribute: false })
  focusId: string | undefined;

  @property({ attribute: false })
  selectedId: string | undefined;

  @property({ type: Boolean })
  search: boolean = false;

  // Controllers run in the order they are created: SelectedInView scrolls before Motion measures where cards ended up.
  private cards = new LazyCards(this);
  protected selectedInView = new SelectedInView(this);
  protected motion = new Motion(this);
  private focused: string | undefined;
  private store = new MultiStoreController(this, [resultIds, searchStore.selectedId, searchStore.focusId]);

  // The controllers read ids and selectedId from the host, so the store's values are copied there before they run.
  protected willUpdate(): void {
    if (!this.search) return;
    [this.ids, this.selectedId, this.focusId] = this.store.values;
  }

  protected updated(): void {
    if (this.focusId && this.focusId !== this.focused && this.focusCard(this.focusId)) this.focused = this.focusId;
  }

  /** Focuses the link of `id`'s card, or scrolls its placeholder in so it loads; true once focus is on its way. */
  focusCard(id: string): boolean {
    const item = this.renderRoot.querySelector<HTMLElement>(`li[data-id="${CSS.escape(id)}"]`);
    if (!item) return false;
    const card = item.querySelector<HTMLElement>(`${brand.elementPrefix}-result-card`);
    if (!card) {
      // Scrolling the placeholder into view is what makes it load; this runs again once the card is in.
      item.scrollIntoView({ block: 'nearest' });
      return false;
    }
    void (card as LitElement).updateComplete.then(() => card.shadowRoot?.querySelector('a')?.focus({ preventScroll: false }));
    return true;
  }

  render() {
    const loaded = this.cards.loaded;
    const tag = unsafeStatic(`${brand.elementPrefix}-result-card`);
    const busy = this.ids.length > 0 && loaded.size === 0;
    const selected = this.selectedId;

    return html`
      <ol aria-busy=${busy ? 'true' : 'false'}>
        ${repeat(this.ids, id => id, id => {
          const data = loaded.get(id);
          return data
            ? html`<li data-id=${id} aria-current=${id === selected ? 'true' : nothing} part=${id === selected ? 'selected' : nothing}>${staticHtml`<${tag} .data=${data}></${tag}>`}</li>`
            : html`<li data-id=${id} data-pending aria-hidden="true" aria-current=${id === selected ? 'true' : nothing} part=${id === selected ? 'selected' : nothing}></li>`;
        })}
      </ol>
    `;
  }
}

define('result-list', ResultList);

type ResultListTag = Record<`${typeof brand.elementPrefix}-result-list`, ResultList>;

declare global {
  interface HTMLElementTagNameMap extends ResultListTag {}
}
