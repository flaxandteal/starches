import { brand } from '@starches/contracts';
import { searchStore } from '@starches/pagefind/store';
import { afterEach, describe, expect, it } from 'vitest';
import './result-count.js';
import type { ResultCount } from './result-count.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-result-count`;

async function count(props: Partial<ResultCount> = {}): Promise<ResultCount> {
  const el = document.createElement(tag) as ResultCount;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const status = (el: ResultCount) => el.shadowRoot!.querySelector('[role="status"]')!;

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('result-count', () => {
  it('has its live region on the first render, before any count', async () => {
    const el = await count();
    expect(status(el)).not.toBeNull();
    expect(status(el).textContent?.trim()).toBe('');
  });

  it('renders the three messages with the numbers as text', async () => {
    expect(status(await count({ shown: 5 })).textContent?.replace(/\s+/g, ' ').trim()).toBe('Showing all 5 search results');
    expect(status(await count({ shown: 5, first: true })).textContent?.replace(/\s+/g, ' ').trim()).toBe('Showing first 5 search results');
    expect(status(await count({ shown: 5, total: 9, first: true })).textContent?.replace(/\s+/g, ' ').trim()).toBe('Showing first 5 / 9 search results');
  });

  it('takes its text from attributes', async () => {
    const el = document.createElement(tag);
    el.setAttribute('label-all', 'Mostrando {shown}');
    document.body.append(el);
    (el as ResultCount).shown = 3;
    await (el as ResultCount).updateComplete;
    expect(status(el as ResultCount).textContent?.trim()).toBe('Mostrando 3');
  });

  it('does not touch the DOM when the count is set to the same value', async () => {
    const el = await count({ shown: 3 });
    let changes = 0;
    const observer = new MutationObserver((records) => { changes += records.length; });
    observer.observe(el.shadowRoot!, { subtree: true, childList: true, characterData: true, attributes: true });
    el.shown = 3;
    await el.updateComplete;
    await new Promise((r) => setTimeout(r));
    expect(changes).toBe(0);
    el.shown = 4;
    await el.updateComplete;
    await new Promise((r) => setTimeout(r));
    expect(changes).toBeGreaterThan(0);
    expect(status(el).textContent).toContain('4');
  });

  it('renders markup in a count as text', async () => {
    const el = await count({ labelAll: '<b>{shown}</b>' } as Partial<ResultCount>);
    el.shown = 1;
    await el.updateComplete;
    expect(status(el).querySelector('b')).toBeNull();
    expect(status(el).textContent).toContain('<b>');
  });

  it('uses a page template in place of the markup', async () => {
    document.head.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="result-count"><p data-field="text"></p></template>`);
    const el = await count({ shown: 2 });
    expect(status(el).querySelector('p')?.textContent).toBe('Showing all 2 search results');
    await expectNoAxeViolations(el);
  });

  it('with search, counts the store results and says when a search is running', async () => {
    const el = await count({ search: true });
    searchStore.loading.set(true);
    await el.updateComplete;
    expect(status(el).textContent?.trim()).toBe('Searching...');
    searchStore.results.set([{ id: 'a' }, { id: 'b' }]);
    searchStore.loading.set(false);
    await el.updateComplete;
    expect(status(el).textContent?.replace(/\s+/g, ' ').trim()).toBe('Showing all 2 search results');
    searchStore.results.set([]);
    await el.updateComplete;
    expect(status(el).textContent?.trim()).toBe('');
  });

  it('without search, ignores the store', async () => {
    searchStore.results.set([{ id: 'a' }]);
    const el = await count({ shown: 4 });
    expect(status(el).textContent?.replace(/\s+/g, ' ').trim()).toBe('Showing all 4 search results');
    searchStore.results.set([]);
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await count({ shown: 2, total: 8, first: true }));
  });
});
