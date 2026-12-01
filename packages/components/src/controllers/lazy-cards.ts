import type { ReactiveController } from 'lit';
import type { CardData, ResultList } from '../components/search/result-list/result-list.js';
import { scrollRoot } from '../utils/scroll-root.js';

/** Calls `load` for each placeholder as it enters the box that really scrolls, and keeps the loaded data. */
export class LazyCards implements ReactiveController {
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
    let data: CardData;
    try {
      data = await this.host.load(id);
    } catch {
      // A card missing since the last build still settles, so its placeholder is not left pending and the list not busy.
      data = { title: '(unavailable)' };
    }
    if (generation !== this.generation) return;
    this.loaded.set(id, data);
    this.host.requestUpdate();
  }
}
