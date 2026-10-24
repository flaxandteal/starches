import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/index.js';
import type { ResultList } from '../src/index.js';
import { expectNoAxeViolations } from './axe.js';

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
    await settle();
    const first = load.mock.calls.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(5);
    expect(el.shadowRoot!.querySelectorAll('li[data-pending]')).toHaveLength(ids.length - first);

    scroller.scrollTop = 2000;
    await settle();
    expect(load.mock.calls.length).toBeGreaterThan(first);
    expect(load.mock.calls.length).toBeLessThan(first * 3 + 5);
    expect(linkOf(el, 'r0')!.textContent).toBe('Title r0');
  });

  it('measures the viewport when an overflow:auto ancestor grows to fit the list', async () => {
    const { box: grower } = box('overflow: auto;');
    const load = loadFrom();
    list(grower, load);
    await settle();
    expect(load.mock.calls.length).toBeGreaterThan(0);
    expect(load.mock.calls.length).toBeLessThan(ids.length / 2);
  });

  it('renders no card from a superseded ids value', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const release: Array<() => void> = [];
    const slow = vi.fn((id: string) => new Promise<Record<string, unknown>>(resolve => release.push(() => resolve({ title: `Old ${id}`, url: '/' }))));
    const el = list(scroller, slow);
    await settle();
    expect(release.length).toBeGreaterThan(0);

    el.ids = ['r0', 'n1'];
    el.load = async id => ({ title: `New ${id}`, url: '/' });
    await settle();
    release.forEach(r => r());
    await settle();

    const titles = [...el.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-result-card`)].map(c => c.shadowRoot!.querySelector('a')!.textContent);
    expect(titles).toEqual(['New r0', 'New n1']);
  });

  it('focuses the link of focusId, scrolling to it first', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const el = list(scroller, loadFrom(), { focusId: 'r40' });
    await vi.waitFor(() => expect(linkOf(el, 'r40')).not.toBeNull());
    await vi.waitFor(() => {
      let active: Element | null = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      expect(active).toBe(linkOf(el, 'r40'));
    });
  });

  it('is an ordered list, busy until a card is in, and passes axe', async () => {
    const { box: scroller } = box('height: 300px; overflow: auto;');
    const el = list(scroller, loadFrom());
    await el.updateComplete;
    const ol = el.shadowRoot!.querySelector('ol')!;
    expect(ol.getAttribute('aria-busy')).toBe('true');
    expect(ol.querySelector('li[data-pending]')!.getAttribute('aria-hidden')).toBe('true');
    await vi.waitFor(() => expect(ol.getAttribute('aria-busy')).toBe('false'));
    await settle();
    await Promise.all(document.getAnimations().map(a => a.finished));
    await expectNoAxeViolations(el);
  });

  it('keeps the nodes of cards in both result sets, drops the removed and fades in the new', async () => {
    const { box: grower } = box('overflow: auto;');
    const el = list(grower, loadFrom(), { ids: ['a', 'b', 'c'] });
    const items = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('li')];
    await vi.waitFor(() => expect(el.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-result-card`)).toHaveLength(3));
    const [a, b, c] = items();

    el.ids = ['b', 'c', 'd'];
    await vi.waitFor(() => expect(linkOf(el, 'd')).not.toBeNull());

    const after = items();
    expect(after.map(li => li.dataset.id)).toEqual(['b', 'c', 'd']);
    expect(after[0]).toBe(b);
    expect(after[1]).toBe(c);
    expect(a.isConnected).toBe(false);
    expect(el.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-result-card`)).toHaveLength(el.ids.length);
    expect(getComputedStyle(after[2]).animationName).toBe('fade-in');
  });

  it('does not fade under prefers-reduced-motion', () => {
    const css = (customElements.get(tag) as unknown as { styles: Array<{ cssText: string }> }).styles.map(s => s.cssText).join('');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*li \{ animation: none; \}/);
  });
});
