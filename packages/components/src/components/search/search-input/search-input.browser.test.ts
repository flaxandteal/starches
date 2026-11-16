import { brand } from '@starches/contracts';
import { searchStore } from '@starches/pagefind/store';
import { afterEach, describe, expect, it } from 'vitest';
import './search-input.js';
import type { SearchInput } from './search-input.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-search-input`;

async function input(): Promise<SearchInput> {
  const el = document.createElement(tag) as SearchInput;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const field = (el: SearchInput) => el.shadowRoot!.querySelector('input')!;

afterEach(() => {
  document.body.replaceChildren();
  searchStore.term.set('');
});

describe('search-input', () => {
  it('writes what is typed to the store term', async () => {
    const el = await input();
    field(el).value = 'mill';
    field(el).dispatchEvent(new Event('input'));
    expect(searchStore.term.get()).toBe('mill');
  });

  it('shows the store term, and a Clear button that empties it', async () => {
    searchStore.term.set('bridge');
    const el = await input();
    expect(field(el).value).toBe('bridge');
    el.shadowRoot!.querySelector<HTMLButtonElement>('button')!.click();
    await el.updateComplete;
    expect(searchStore.term.get()).toBe('');
    expect(field(el).value).toBe('');
    expect(el.shadowRoot!.querySelector('button')).toBeNull();
  });

  it('empties the term and the box on Escape', async () => {
    const el = await input();
    field(el).value = 'abbey';
    field(el).dispatchEvent(new Event('input'));
    await el.updateComplete;
    field(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(searchStore.term.get()).toBe('');
    expect(field(el).value).toBe('');
  });

  it('passes axe', async () => {
    searchStore.term.set('mill');
    await expectNoAxeViolations(await input());
  });
});
