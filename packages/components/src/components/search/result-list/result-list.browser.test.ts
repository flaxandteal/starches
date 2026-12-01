import { brand } from '@starches/contracts';
import { searchStore } from '@starches/pagefind/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import './result-list.js';
import type { ResultList } from '../../../index.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

// vi.waitFor gives up after 1 s, which a loaded machine can exceed.
const waitFor = (check: () => unknown) => vi.waitFor(check, { timeout: 10000 });
const tag = `${brand.elementPrefix}-result-list`;
const ids = Array.from({ length: 75 }, (_, i) => `r${i}`);
const settle = () => new Promise(resolve => setTimeout(resolve, 150));
const loadFrom = () => vi.fn(async (id: string) => ({ title: `Title ${id}`, url: `/${id}` }));

function box(style: string, wrap?: string): { box: HTMLElement; inner: HTMLElement } {
  const outer = document.createElement('div');
  outer.style.cssText = style;
  let inner = outer;
  if (wrap) {
    inner = document.createElement('div');
    inner.style.cssText = wrap;
    outer.append(inner);
  }
  document.body.append(outer);
  return { box: outer, inner };
}

function list(parent: HTMLElement, load: (id: string) => Promise<Record<string, unknown>>, over: Partial<ResultList> = {}): ResultList {
  const el = document.createElement(tag) as ResultList;
  Object.assign(el, { ids, load }, over);
  parent.append(el);
  return el;
}

const linkOf = (el: ResultList, id: string) =>
  el.shadowRoot!.querySelector(`li[data-id="${id}"] ${brand.elementPrefix}-result-card`)!.shadowRoot!.querySelector('a');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('result-list', () => {
  it('registers <elementPrefix>-result-list from brand', () => {
    expect(customElements.get(tag)).toBeDefined();
  });

  it('loads only the visible cards, then more on scrolling', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const load = loadFrom();
    const el = list(scroller, load);
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(0));
    const pending = () => el.shadowRoot!.querySelectorAll('li[data-pending]').length;
    await waitFor(() => expect(pending()).toBe(ids.length - load.mock.calls.length));
    const first = load.mock.calls.length;
    expect(first).toBeLessThanOrEqual(5);
    expect(el.shadowRoot!.querySelectorAll('li[data-pending]')).toHaveLength(ids.length - first);

    scroller.scrollTop = 2000;
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(first));
    await waitFor(() => expect(pending()).toBe(ids.length - load.mock.calls.length));
    expect(load.mock.calls.length).toBeGreaterThan(first);
    expect(load.mock.calls.length).toBeLessThan(first * 3 + 5);
    expect(linkOf(el, 'r0')!.textContent).toBe('Title r0');
  });

  it('shows a card that fails to load as unavailable, and stops being busy', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const load = vi.fn(async (id: string) => {
      throw new Error(`404 cards/${id}.json`);
    });
    const el = list(scroller, load, { ids: ['gone'] });
    await waitFor(() => expect(linkOf(el, 'gone')!.textContent).toBe('(unavailable)'));
    expect(el.shadowRoot!.querySelector('ol')!.getAttribute('aria-busy')).toBe('false');
  });

  it('measures the viewport when an overflow:auto ancestor grows to fit the list', async () => {
    const { box: grower } = box('overflow: auto;');
    const load = loadFrom();
    list(grower, load);
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(0));
    expect(load.mock.calls.length).toBeLessThan(ids.length / 2);
  });

  it('renders no card from a superseded ids value', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const release: Array<() => void> = [];
    const slow = vi.fn((id: string) => new Promise<Record<string, unknown>>(resolve => release.push(() => resolve({ title: `Old ${id}`, url: '/' }))));
    const el = list(scroller, slow);
    await waitFor(() => expect(release.length).toBeGreaterThan(0));

    el.ids = ['r0', 'n1'];
    el.load = async id => ({ title: `New ${id}`, url: '/' });
    await waitFor(() => expect(linkOf(el, 'n1')?.textContent).toBe('New n1'));
    release.forEach(r => r());
    await settle();

    const titles = [...el.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-result-card`)].map(c => c.shadowRoot!.querySelector('a')!.textContent);
    expect(titles).toEqual(['New r0', 'New n1']);
  });

  it('focuses the link of focusId, scrolling to it first', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const el = list(scroller, loadFrom(), { focusId: 'r40' });
    await waitFor(() => expect(linkOf(el, 'r40')).not.toBeNull());
    await waitFor(() => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      expect(active).toBe(linkOf(el, 'r40'));
    });
  });

  it('is an ordered list, busy until a card is in, and passes axe', async () => {
    // Cards fade in as they load; axe must not measure one mid-fade, and motion is not under test here.
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const el = list(scroller, loadFrom());
    await el.updateComplete;
    const ol = el.shadowRoot!.querySelector('ol')!;
    expect(ol.getAttribute('aria-busy')).toBe('true');
    expect(ol.querySelector('li[data-pending]')!.getAttribute('aria-hidden')).toBe('true');
    await waitFor(() => expect(ol.getAttribute('aria-busy')).toBe('false'));
    await waitFor(() => expect(document.getAnimations()).toHaveLength(0));
    await expectNoAxeViolations(el);
  });

  const abcd = ['a', 'b', 'c', 'd'];
  const lis = (el: ResultList) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('li:not([data-leaving])')];
  const animationsOf = (li: HTMLElement) => li.getAnimations();
  const transformOf = (animation: Animation) => String(((animation.effect as KeyframeEffect).getKeyframes()[0] as { transform?: string }).transform);
  const cardCount = (el: ResultList) => el.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-result-card`).length;

  async function loaded(initial: string[]) {
    const { box: grower } = box('overflow: auto;');
    const el = list(grower, loadFrom(), { ids: initial });
    await waitFor(() => expect(cardCount(el)).toBe(initial.length));
    await Promise.all(document.getAnimations().map(a => a.finished));
    return el;
  }

  it('slides kept cards, fades the new one in and the removed one out', async () => {
    const el = await loaded(abcd);
    const [a, b, c, d] = lis(el);

    const animate = Element.prototype.animate;
    vi.spyOn(Element.prototype, 'animate').mockImplementation(function (this: Element, ...args) {
      const animation = animate.apply(this, args);
      animation.pause();
      return animation;
    });
    el.ids = ['c', 'd', 'e'];
    await waitFor(() => expect(linkOf(el, 'e')).not.toBeNull());

    const after = lis(el);
    expect(after.map(li => li.dataset.id)).toEqual(['c', 'd', 'e']);
    expect([after[0], after[1]]).toEqual([c, d]);
    for (const kept of [c, d]) {
      const slide = animationsOf(kept).find(x => transformOf(x) !== 'undefined');
      expect(slide?.playState).toBe('paused');
      expect(transformOf(slide!)).toMatch(/translate\(0px, [1-9]/);
    }
    const fade = animationsOf(after[2]).find(x => transformOf(x) === 'undefined');
    expect(fade?.playState).toBe('paused');

    expect(el.shadowRoot!.querySelectorAll('li[data-leaving]')).toHaveLength(2);
    expect(a.getAttribute('aria-hidden')).toBe('true');
    expect(b.isConnected).toBe(true);
    vi.restoreAllMocks();
    for (const x of el.shadowRoot!.getAnimations()) x.finish();
    await waitFor(() => expect(a.isConnected).toBe(false));
    expect(b.isConnected).toBe(false);
  });

  it('plays no animation under prefers-reduced-motion', async () => {
    const el = await loaded(abcd);
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);

    el.ids = ['c', 'd', 'e'];
    await waitFor(() => expect(linkOf(el, 'e')).not.toBeNull());

    expect(lis(el).map(li => li.dataset.id)).toEqual(['c', 'd', 'e']);
    expect(el.shadowRoot!.querySelectorAll('li[data-leaving]')).toHaveLength(0);
    expect(el.shadowRoot!.getAnimations()).toHaveLength(0);
    vi.restoreAllMocks();
  });

  it('cancels running motion on a second change and ends with the cards in place', async () => {
    const el = await loaded(abcd);
    el.ids = ['c', 'd', 'e'];
    await waitFor(() => expect(linkOf(el, 'e')).not.toBeNull());
    const first = el.shadowRoot!.getAnimations();
    expect(first.length).toBeGreaterThan(0);

    el.ids = ['e', 'c', 'd'];
    await el.updateComplete;
    expect(first.every(x => x.playState === 'idle')).toBe(true);
    await waitFor(() => expect(el.shadowRoot!.querySelectorAll('li[data-leaving]')).toHaveLength(0));
    await waitFor(() => expect(el.shadowRoot!.getAnimations()).toHaveLength(0));

    const ol = el.shadowRoot!.querySelector('ol')!;
    const tops = lis(el).map(li => li.getBoundingClientRect().top);
    expect(lis(el).map(li => li.dataset.id)).toEqual(['e', 'c', 'd']);
    expect(tops).toEqual([...tops].sort((x, y) => x - y));
    expect(tops[0]).toBe(ol.getBoundingClientRect().top);
    expect(el.shadowRoot!.querySelectorAll('li[data-leaving]')).toHaveLength(0);
  });

  describe('selectedId', () => {
    const deepActive = () => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return active;
    };
    const itemOf = (el: ResultList, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`li[data-id="${id}"]`)!;
    const inView = (scroller: HTMLElement, item: HTMLElement) => {
      const outer = scroller.getBoundingClientRect();
      const rect = item.getBoundingClientRect();
      return rect.top >= outer.top && rect.bottom <= outer.bottom;
    };
    // Scroll positions are what is under test; a card mid-slide would be measured where it started.
    const stillMotion = () => vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);

    it('marks the selected card and keeps it in view as ids are added before it', async () => {
      stillMotion();
      const { box: scroller } = box('height: 300px; overflow: auto;');
      const el = list(scroller, loadFrom(), { ids: ['r40', 'r41'], selectedId: 'r40' });
      await waitFor(() => expect(linkOf(el, 'r40')).not.toBeNull());
      expect(itemOf(el, 'r40').getAttribute('aria-current')).toBe('true');
      expect(itemOf(el, 'r40').getAttribute('part')).toBe('selected');
      expect(itemOf(el, 'r41').hasAttribute('aria-current')).toBe(false);

      for (const before of [10, 40]) {
        el.ids = [...ids.slice(0, before), 'r40', 'r41'];
        await el.updateComplete;
        expect(el.shadowRoot!.querySelectorAll('li')).toHaveLength(before + 2);
        expect(scroller.scrollTop).toBeGreaterThan(0);
        expect(inView(scroller, itemOf(el, 'r40'))).toBe(true);
        expect(itemOf(el, 'r40').getAttribute('aria-current')).toBe('true');
      }
    });

    it('scrolls a newly selected card into view without a change to ids', async () => {
      stillMotion();
      const { box: scroller } = box('height: 300px; overflow: auto;');
      const el = list(scroller, loadFrom(), { selectedId: 'r0' });
      await waitFor(() => expect(linkOf(el, 'r0')).not.toBeNull());
      expect(scroller.scrollTop).toBe(0);
      // With focus outside the list, only the selection itself can scroll the card in.
      const outside = document.createElement('button');
      outside.textContent = 'Map';
      document.body.append(outside);
      outside.focus();

      el.selectedId = 'r60';
      await el.updateComplete;
      expect(scroller.scrollTop).toBeGreaterThan(0);
      expect(inView(scroller, itemOf(el, 'r60'))).toBe(true);
      expect(itemOf(el, 'r60').getAttribute('aria-current')).toBe('true');
      expect(itemOf(el, 'r0').hasAttribute('aria-current')).toBe(false);
    });

    it('takes focus only when first selected', async () => {
      stillMotion();
      const { box: scroller } = box('height: 300px; overflow: auto;');
      const outside = document.createElement('button');
      outside.textContent = 'Elsewhere';
      document.body.append(outside);
      const el = list(scroller, loadFrom(), { selectedId: 'r40' });
      await waitFor(() => expect(deepActive()).toBe(linkOf(el, 'r40')));

      outside.focus();
      el.ids = ['r39', ...ids];
      await el.updateComplete;
      await settle();
      expect(inView(scroller, itemOf(el, 'r40'))).toBe(true);
      expect(document.activeElement).toBe(outside);
    });

    it('leaves focus where it is when it is already outside the list', async () => {
      const { box: scroller } = box('height: 300px; overflow: auto;');
      const outside = document.createElement('button');
      outside.textContent = 'Popup';
      document.body.append(outside);
      outside.focus();
      const el = list(scroller, loadFrom(), { selectedId: 'r40' });
      await waitFor(() => expect(linkOf(el, 'r40')).not.toBeNull());
      await settle();
      expect(document.activeElement).toBe(outside);
    });

    it('emits deselect once the selected id leaves ids, and marks nothing', async () => {
      const { box: scroller } = box('height: 300px; overflow: auto;');
      const el = list(scroller, loadFrom(), { ids: abcd, selectedId: 'b' });
      const deselect = vi.fn();
      el.addEventListener(`${brand.eventPrefix}deselect`, deselect);
      await waitFor(() => expect(linkOf(el, 'b')).not.toBeNull());
      expect(el.shadowRoot!.querySelectorAll('li[aria-current]')).toHaveLength(1);
      expect(deselect).not.toHaveBeenCalled();

      el.ids = ['a', 'c', 'd'];
      await el.updateComplete;
      expect(deselect).toHaveBeenCalledTimes(1);
      expect(lis(el).map(li => li.dataset.id)).toEqual(['a', 'c', 'd']);
      // The removed card may still be fading out; it is no longer one of the list's items.
      expect(el.shadowRoot!.querySelectorAll('li[aria-current]:not([data-leaving])')).toHaveLength(0);
    });

    it('passes axe with a selected card', async () => {
      stillMotion();
      const { box: scroller } = box('height: 300px; overflow: auto;');
      const el = list(scroller, loadFrom(), { ids: abcd, selectedId: 'b' });
      await waitFor(() => expect(cardCount(el)).toBe(abcd.length));
      expect(itemOf(el, 'b').getAttribute('aria-current')).toBe('true');
      await expectNoAxeViolations(el);
    });
  });

  describe('search', () => {
    const idsOf = (el: ResultList) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('li:not([data-leaving])')].map(li => li.dataset.id);

    afterEach(() => {
      searchStore.results.set([]);
      searchStore.selectedId.set(undefined);
    });

    it('lists the store results and marks the store selection; without search it keeps its own ids', async () => {
      const { box: scroller } = box('height: 300px; overflow: auto;');
      searchStore.results.set([{ id: 'r1' }, { id: 'r2' }]);
      searchStore.selectedId.set('r2');
      const el = list(scroller, loadFrom(), { search: true });
      const own = list(scroller, loadFrom(), { ids: ['r9'] });
      await waitFor(() => expect(idsOf(el)).toEqual(['r1', 'r2']));
      expect(el.shadowRoot!.querySelector('li[data-id="r2"]')!.getAttribute('aria-current')).toBe('true');

      searchStore.results.set([{ id: 'r3' }]);
      await el.updateComplete;
      expect(idsOf(el)).toEqual(['r3']);
      expect(idsOf(own)).toEqual(['r9']);
    });
  });
});
