import { brand } from '@starches/contracts';
import { searchStore } from '@starches/pagefind/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './search-filters.js';
import type { SearchFilters } from './search-filters.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-search-filters`;

async function filters(props: Partial<SearchFilters> = {}): Promise<SearchFilters> {
  const el = document.createElement(tag) as SearchFilters;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const groups = (el: SearchFilters) => [...el.shadowRoot!.querySelectorAll('fieldset')];
const radio = (el: SearchFilters, name: string, label: string) =>
  [...el.shadowRoot!.querySelectorAll<HTMLLabelElement>(`fieldset#group-${name} label`)].find((l) => text(l)?.startsWith(label))!.querySelector('input')!;

beforeEach(() => {
  vi.spyOn(window, 'fetch').mockImplementation(async (url) =>
    String(url).endsWith('filter-labels.json')
      ? new Response(JSON.stringify({ tags: { nihr: 'NI Heritage Record' } }), { headers: { 'content-type': 'application/json' } })
      : new Response('', { status: 404 }));
  searchStore.available.set({ tags: { nihr: 3, hbr: 2 }, designations: { listed: 1 } });
  searchStore.total.set(5);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  searchStore.available.set({});
  searchStore.filters.set({});
  searchStore.total.set(undefined);
});

describe('search-filters', () => {
  it('renders a group per filter, with All and each value with its build-time label and count', async () => {
    const el = await filters({ labels: { tags: 'Registers' } });
    await vi.waitFor(() => expect(text(radio(el, 'tags', 'NI Heritage').parentElement)).toBe('NI Heritage Record (3)'));
    expect(groups(el).map((g) => text(g.querySelector('legend')))).toEqual(['Filter results by Registers', 'Filter results by Designations']);
    expect([...groups(el)[0].querySelectorAll('label')].map(text)).toEqual(['All (5)', 'hbr (2)', 'NI Heritage Record (3)']);
  });

  it('opens one group at a time', async () => {
    const el = await filters();
    expect(groups(el).map((g) => g.hidden)).toEqual([false, true]);
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="name"]')[1].click();
    await el.updateComplete;
    expect(groups(el).map((g) => g.hidden)).toEqual([true, false]);
    expect([...el.shadowRoot!.querySelectorAll('[part="name"]')].map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
  });

  it('choosing a value sets the filter, and All clears it', async () => {
    const el = await filters();
    radio(el, 'tags', 'hbr').click();
    expect(searchStore.filters.get()).toEqual({ tags: ['hbr'] });
    radio(el, 'tags', 'All').click();
    expect(searchStore.filters.get()).toEqual({ tags: [] });
  });

  it('checks the values the store holds, so filters restored from the URL show as chosen', async () => {
    searchStore.filters.set({ tags: ['hbr'] });
    const el = await filters();
    expect(radio(el, 'tags', 'hbr').checked).toBe(true);
    expect(radio(el, 'tags', 'All').checked).toBe(false);
    expect(radio(el, 'designations', 'All').checked).toBe(true);
  });

  it('lists the chosen values as chips whose button removes the filter', async () => {
    searchStore.filters.set({ tags: ['nihr'], designations: [] });
    const el = await filters();
    await vi.waitFor(() => expect(text(el.shadowRoot!.querySelector('[part="chip"]'))).toBe('NI Heritage Record×'));
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove"]')!;
    expect(remove.getAttribute('aria-label')).toBe('Remove NI Heritage Record');
    remove.click();
    await el.updateComplete;
    expect(searchStore.filters.get()).toEqual({ tags: [], designations: [] });
    expect(el.shadowRoot!.querySelector('[part="active"]')).toBeNull();
  });

  it('passes axe', async () => {
    searchStore.filters.set({ tags: ['hbr'] });
    await expectNoAxeViolations(await filters());
  });
});
