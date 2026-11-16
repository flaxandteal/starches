import type { ReactiveController } from 'lit';
import type { ResultList } from '../components/search/result-list/result-list.js';
import { reducedMotion } from '../utils/reduced-motion.js';
import { scrollRoot } from '../utils/scroll-root.js';

const MOTION_MS = 400;
const NEAR_PX = 200;

/** Slides kept cards to their new place, fades new cards in and removed cards out, for cards in or near view. */
export class Motion implements ReactiveController {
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
