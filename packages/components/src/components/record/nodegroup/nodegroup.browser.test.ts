import { brand } from '@starches/contracts';
import type { RenderedGroup } from '@starches/templates/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import './nodegroup.js';
import type { Nodegroup } from './nodegroup.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';
import { settle } from '../../../../test/dom.js';

const field = (label: string, text: string) => ({ type: 'field' as const, label, values: [{ text, kind: 'text' as const }] });

const group: RenderedGroup = {
  type: 'group',
  title: 'Address',
  icon: 'fa-map',
  rows: [
    [field('Street', '5 Quill Lane'), field('Suburb', 'Tarnside'), { type: 'text', values: [{ text: 'Near the mill', kind: 'text' }] }, field('Postcode', '4000')],
    [{ type: 'html', line: 1, html: '<p class="note">Heritage listed<img src="x" alt="" onerror="window.hacked=1"></p>' }],
  ],
};

async function mount(data: RenderedGroup): Promise<Nodegroup> {
  const el = document.createElement(`${brand.elementPrefix}-nodegroup`);
  el.data = data;
  document.body.append(el);
  await settle(document);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  delete (window as unknown as { hacked?: number }).hacked;
});

describe('nodegroup', () => {
  it('is an open accordion headed by its title, with a decorative icon', async () => {
    const root = (await mount(group)).shadowRoot!;
    expect(root.querySelector(`${brand.elementPrefix}-accordion`)!.hasAttribute('open')).toBe(true);
    const title = root.querySelector('h3[slot="summary"]')!;
    expect(title.textContent!.trim()).toBe('Address');
    expect(title.querySelector('.icon.fa-map')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('puts consecutive fields in one dl, and starts a new one after any other item', async () => {
    const root = (await mount(group)).shadowRoot!;
    const lists = [...root.querySelectorAll('dl')].map((dl) => [...dl.querySelectorAll('dt')].map((dt) => dt.textContent));
    expect(lists).toEqual([['Street', 'Suburb'], ['Postcode']]);
    expect(root.querySelector('dl + p[part="text"] + dl')!.previousElementSibling!.textContent).toBe('Near the mill');
  });

  it('sanitises an html block', async () => {
    const root = (await mount(group)).shadowRoot!;
    expect(root.querySelector('p.note')!.textContent).toBe('Heritage listed');
    expect(root.querySelector('p.note img')!.hasAttribute('onerror')).toBe(false);
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await mount(group));
  });
});
