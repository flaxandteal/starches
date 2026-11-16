import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './page-header.js';
import type { PageHeader } from './page-header.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-page-header`;

async function header(lead = 'A water-powered corn mill.'): Promise<PageHeader> {
  document.body.insertAdjacentHTML('beforeend', `<main><${tag} heading="Quill Mill" lead="${lead}"><button slot="actions">Download PDF</button></${tag}></main>`);
  const el = document.querySelector(tag) as PageHeader;
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('page header', () => {
  it('shows the title as the page heading, the lead, and the slotted actions', async () => {
    const root = (await header()).shadowRoot!;
    expect(root.querySelector('h1')?.textContent).toBe('Quill Mill');
    expect(root.querySelector('p')?.textContent).toBe('A water-powered corn mill.');
    const slot = root.querySelector<HTMLSlotElement>('slot[name="actions"]')!;
    expect(slot.assignedElements().map((el) => el.textContent)).toEqual(['Download PDF']);
  });

  it('takes no space while hidden, and shows once unhidden', async () => {
    const el = await header();
    el.hidden = true;
    expect(el.getBoundingClientRect().height).toBe(0);
    el.hidden = false;
    expect(el.getBoundingClientRect().height).toBeGreaterThan(0);
  });

  it('leaves out the lead when there is none', async () => {
    expect((await header('')).shadowRoot!.querySelector('p')).toBeNull();
  });

  it('uses a page template in place of the markup', async () => {
    document.head.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="page-header"><h1 class="mine" data-field="heading"></h1></template>`);
    const root = (await header()).shadowRoot!;
    expect(root.querySelector('h1.mine')?.textContent).toBe('Quill Mill');
    expect(root.querySelector('p')).toBeNull();
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await header());
  });
});
