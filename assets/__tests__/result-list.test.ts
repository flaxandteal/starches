import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultList, scrollRoot } from '../result-list';

const sized = (el: HTMLElement, overflowY: string, scrollHeight: number, clientHeight: number) => {
  el.style.overflowY = overflowY;
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
  return el;
};

describe('scrollRoot', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('returns the ancestor that scrolls and skips an overflow:auto box that fits its content', () => {
    const scroller = sized(document.createElement('div'), 'auto', 900, 300);
    const growing = sized(document.createElement('div'), 'auto', 900, 900);
    scroller.appendChild(growing);
    document.body.appendChild(scroller);
    expect(scrollRoot(growing)).toBe(scroller);
  });

  it('returns null when nothing scrolls', () => {
    const growing = sized(document.createElement('div'), 'auto', 900, 900);
    document.body.appendChild(growing);
    expect(scrollRoot(growing)).toBeNull();
  });
});

describe('ResultList', () => {
  const observers: { root: Element | null; observed: Element[]; fire: (el: Element) => void }[] = [];

  afterEach(() => {
    observers.length = 0;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const setup = async (scrollerHeights: [number, number]) => {
    vi.stubGlobal('IntersectionObserver', class {
      record = { root: null as Element | null, observed: [] as Element[], fire: (_el: Element) => {} };
      constructor(cb: (entries: any[]) => void, opts: { root: Element | null }) {
        this.record.root = opts.root;
        this.record.fire = (el) => cb([{ target: el, isIntersecting: true }]);
        observers.push(this.record);
      }
      observe(el: Element) { this.record.observed.push(el); }
      unobserve() {}
    });
    const scroller = sized(document.createElement('div'), 'auto', ...scrollerHeights);
    const container = document.createElement('div');
    container.id = 'results';
    scroller.appendChild(container);
    document.body.appendChild(scroller);

    const handlers: Record<string, (arg?: any) => any> = {};
    const list = new ResultList({
      containerElement: '#results',
      placeholderTemplate: () => '<li class="ph"></li>',
      resultTemplate: (data: any) => `<li class="card">${data.title}</li>`,
    });
    list.register({ on: (name: string, fn: any) => { handlers[name] = fn; } });
    const results = [0, 1, 2].map((i) => ({ data: vi.fn(async () => ({ title: `r${i}` })) }));
    await handlers.results({ results });
    return { scroller, container, results };
  };

  it('observes inside the ancestor that scrolls and fetches only cards that intersect', async () => {
    const { scroller, container, results } = await setup([900, 300]);
    const [observer] = observers;
    expect(observer.root).toBe(scroller);
    expect(observer.observed).toHaveLength(3);
    expect(results.every((r) => r.data.mock.calls.length === 0)).toBe(true);

    observer.fire(observer.observed[1]);
    await vi.waitFor(() => expect(container.querySelectorAll('.card')).toHaveLength(1));
    expect(results.map((r) => r.data.mock.calls.length)).toEqual([0, 1, 0]);
    expect(container.children).toHaveLength(3);
    expect(container.children[1].textContent).toBe('r1');
  });

  it('uses the viewport when no ancestor scrolls', async () => {
    await setup([300, 300]);
    expect(observers[0].root).toBeNull();
  });
});
