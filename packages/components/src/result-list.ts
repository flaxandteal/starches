import { brand } from '@starches/contracts';
import { LitElement, css, html, type ReactiveController } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { define } from './define.js';
import './result-card.js';
import { structure, token } from './styles.js';

type CardData = Record<string, unknown>;

/** The parent in the flattened tree: across a shadow root it is the host. */
function parentOf(node: HTMLElement): HTMLElement | null {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? (root.host as HTMLElement) : null;
}

function scrolls(el: HTMLElement): boolean {
  const overflowY = window.getComputedStyle(el).overflowY;
  return (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight;
}

/** Nearest ancestor that really scrolls, or null (the viewport) when none does. */
export function scrollRoot(el: HTMLElement | null): HTMLElement | null {
  for (let node = el; node && node !== document.body && node !== document.documentElement; node = parentOf(node)) {
    if (scrolls(node)) return node;
  }
  return null;
}

/** Calls `load` for each placeholder as it enters the box that really scrolls, and keeps the loaded data. */
class LazyCards implements ReactiveController {
  loaded = new Map<string, CardData>();
  private ids: string[] | undefined;
  private generation = 0;
  private observer?: IntersectionObserver;

  constructor(private host: ResultList) {
    host.addController(this);
  }

  hostUpdate(): void {
    if (this.host.ids === this.ids) return;
    this.ids = this.host.ids;
    this.generation++;
    const kept = new Map<string, CardData>();
    for (const id of this.host.ids) {
      const data = this.loaded.get(id);
      if (data) kept.set(id, data);
    }
    this.loaded = kept;
    this.observer?.disconnect();
    this.observer = undefined;
  }

  // Observing waits until the placeholders are rendered: scrollRoot needs the list's real height.
  hostUpdated(): void {
    if (this.observer) return;
    const placeholders = this.host.renderRoot.querySelectorAll<HTMLElement>('li[data-pending]');
    if (placeholders.length === 0) return;
    const generation = this.generation;
    this.observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          this.observer?.unobserve(entry.target);
          void this.fetch((entry.target as HTMLElement).dataset.id!, generation);
        }
      },
      { root: scrollRoot(this.host.renderRoot.querySelector('ol')), rootMargin: '0px', threshold: 0.01 },
    );
    placeholders.forEach(li => this.observer!.observe(li));
  }

  hostDisconnected(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.ids = undefined;
  }

  private async fetch(id: string, generation: number): Promise<void> {
    const data = await this.host.load(id);
    if (generation !== this.generation) return;
    this.loaded.set(id, data);
    this.host.requestUpdate();
  }
}

/** Ordered list of result cards for `ids`; each card's data comes from `load(id)` only once it is in view. `focusId` focuses that result's link. */
export class ResultList extends LitElement {
  static properties = {
    ids: { attribute: false },
    load: { attribute: false },
    focusId: { attribute: false },
  };
  static styles = [
    structure,
    css`
      ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: ${token('card.gap')}; }
      li { min-height: 6rem; }
      li[data-pending] { border: 1px solid ${token('card.border')}; }
      li:not([data-pending]) { animation: fade-in 400ms ease-out; }
      @keyframes fade-in { from { opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { li { animation: none; } }
    `,
  ];

  declare ids: string[];
  declare load: (id: string) => Promise<CardData>;
  declare focusId: string | undefined;

  private cards = new LazyCards(this);
  private focused: string | undefined;

  constructor() {
    super();
    this.ids = [];
    this.load = async () => ({});
  }

  protected updated(): void {
    if (!this.focusId || this.focusId === this.focused) return;
    const item = this.renderRoot.querySelector<HTMLElement>(`li[data-id="${CSS.escape(this.focusId)}"]`);
    if (!item) return;
    const card = item.querySelector<HTMLElement>(`${brand.elementPrefix}-result-card`);
    if (!card) {
      // Scrolling the placeholder into view is what makes it load; this runs again once the card is in.
      item.scrollIntoView({ block: 'nearest' });
      return;
    }
    this.focused = this.focusId;
    void (card as LitElement).updateComplete.then(() => card.shadowRoot?.querySelector('a')?.focus({ preventScroll: false }));
  }

  render() {
    const loaded = this.cards.loaded;
    const tag = unsafeStatic(`${brand.elementPrefix}-result-card`);
    const busy = this.ids.length > 0 && loaded.size === 0;

    return html`
      <ol aria-busy=${busy ? 'true' : 'false'}>
        ${repeat(this.ids, id => id, id => {
          const data = loaded.get(id);
          return data
            ? html`<li data-id=${id}>${staticHtml`<${tag} .data=${data}></${tag}>`}</li>`
            : html`<li data-id=${id} data-pending aria-hidden="true"></li>`;
        })}
      </ol>
    `;
  }
}

define('result-list', ResultList);
