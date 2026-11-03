import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing, type ReactiveController } from 'lit';
import { property } from 'lit/decorators.js';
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

const MOTION_MS = 400;
const NEAR_PX = 200;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Slides kept cards to their new place, fades new cards in and removed cards out, for cards in or near view. */
class Motion implements ReactiveController {
  private before = new Map<string, { el: HTMLElement; rect: DOMRect }>();
  private running: Animation[] = [];
  private shown = new WeakSet<HTMLElement>();
  private ids: string[] | undefined;

  constructor(private host: ResultList) {
    host.addController(this);
  }

  private items(): HTMLElement[] {
    return [...this.host.renderRoot.querySelectorAll<HTMLElement>('li:not([data-leaving])')];
  }

  private play(el: HTMLElement, keyframes: Keyframe[]): Animation {
    const animation = el.animate(keyframes, { duration: MOTION_MS, easing: 'ease-out' });
    this.running.push(animation);
    return animation;
  }

  // Reads where every card is now, mid-flight included, then cancels what is running.
  hostUpdate(): void {
    if (this.host.ids === this.ids) return;
    this.ids = this.host.ids;
    this.before = new Map(this.items().map(el => [el.dataset.id!, { el, rect: el.getBoundingClientRect() }]));
    this.running.forEach(animation => animation.cancel());
    this.running = [];
  }

  hostUpdated(): void {
    const items = this.items();
    const fresh = items.filter(el => !el.hasAttribute('data-pending') && !this.shown.has(el));
    fresh.forEach(el => this.shown.add(el));
    const before = this.before;
    this.before = new Map();
    if (reducedMotion()) return;

    const ol = this.host.renderRoot.querySelector('ol')!;
    const root = scrollRoot(ol);
    const view = root ? root.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const near = (rect: DOMRect) => rect.bottom > view.top - NEAR_PX && rect.top < view.bottom + NEAR_PX;
    const olRect = ol.getBoundingClientRect();
    const rects = new Map(items.map(el => [el, el.getBoundingClientRect()]));

    for (const el of items) {
      const was = before.get(el.dataset.id!);
      const now = rects.get(el)!;
      if (was?.el === el && (was.rect.left !== now.left || was.rect.top !== now.top) && (near(was.rect) || near(now))) {
        this.play(el, [{ transform: `translate(${was.rect.left - now.left}px, ${was.rect.top - now.top}px)` }, { transform: 'none' }]);
      }
      if (fresh.includes(el) && near(now)) this.play(el, [{ opacity: 0 }, { opacity: 1 }]);
    }

    for (const { el, rect } of before.values()) {
      if (el.isConnected || !near(rect)) continue;
      el.setAttribute('data-leaving', '');
      el.setAttribute('aria-hidden', 'true');
      el.inert = true;
      Object.assign(el.style, { top: `${rect.top - olRect.top}px`, left: `${rect.left - olRect.left}px`, width: `${rect.width}px` });
      ol.append(el);
      const leaving = this.play(el, [{ opacity: 1 }, { opacity: 0 }]);
      leaving.onfinish = leaving.oncancel = () => el.remove();
    }
  }
}

/** Keeps the card of `selectedId` in view after each `ids` change, focuses it once when first selected, and reports when it has left `ids`. */
class SelectedInView implements ReactiveController {
  private ids: string[] | undefined;
  private selectedId: string | undefined;
  private wantsFocus = false;

  constructor(private host: ResultList) {
    host.addController(this);
  }

  // Runs before Motion measures where cards ended up, so the scroll is part of the move it animates.
  hostUpdated(): void {
    const { ids, selectedId } = this.host;
    const reselected = selectedId !== this.selectedId;
    const changed = reselected || ids !== this.ids;
    this.ids = ids;
    this.selectedId = selectedId;
    // Focus already elsewhere (a popup, the map) is left where it is.
    if (reselected) this.wantsFocus = document.activeElement === document.body || this.host.matches(':focus-within');
    if (!selectedId) return;
    if (!ids.includes(selectedId)) {
      this.wantsFocus = false;
      if (changed) this.host.dispatchEvent(new CustomEvent(`${brand.eventPrefix}deselect`, { bubbles: true, composed: true }));
      return;
    }
    if (changed) this.host.renderRoot.querySelector(`li[data-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' });
    // A placeholder takes focus once its card has loaded, on a later update.
    if (this.wantsFocus && this.host.focusCard(selectedId)) this.wantsFocus = false;
  }
}

/** Ordered list of result cards for `ids`; each card's data comes from `load(id)` only once it is in view. `focusId` focuses that result's link; `selectedId` marks its card and keeps it in view, and a `deselect` event says it has left `ids`. */
export class ResultList extends LitElement {
  static styles = [
    structure,
    css`
      ol { position: relative; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: ${token('card.gap')}; }
      li { min-height: 6rem; }
      li[data-pending] { border: 1px solid ${token('card.border')}; border-radius: ${token('card.radius')}; }
      li[aria-current] { outline: 3px solid ${token('color.border.strong')}; outline-offset: -3px; border-radius: ${token('card.radius')}; }
      li[data-leaving] { position: absolute; margin: 0; pointer-events: none; }
    `,
  ];

  @property({ attribute: false }) accessor ids: string[] = [];
  @property({ attribute: false }) accessor load: (id: string) => Promise<CardData> = async () => ({});
  @property({ attribute: false }) accessor focusId: string | undefined;
  @property({ attribute: false }) accessor selectedId: string | undefined;

  private cards = new LazyCards(this);
  private focused: string | undefined;

  constructor() {
    super();
    new SelectedInView(this);
    new Motion(this);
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
