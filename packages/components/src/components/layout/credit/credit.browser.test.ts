import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './credit.js';
import type { Credit } from './credit.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-credit`;

async function credit(hidden = false): Promise<Credit> {
  const el = document.createElement(tag) as Credit;
  el.hidden = hidden;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('credit', () => {
  it('links to the company from brand', async () => {
    const link = (await credit()).shadowRoot!.querySelector('a')!;
    expect(link.textContent).toBe(brand.creditName);
    expect(link.getAttribute('href')).toBe(brand.creditUrl);
  });

  it('changes its lead-in from the label attribute', async () => {
    const el = await credit();
    el.label = 'Made by';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('p')?.textContent).toContain('Made by');
  });

  it('is not displayed while hidden and shows again when unhidden', async () => {
    const el = await credit(true);
    expect(getComputedStyle(el).display).toBe('none');
    el.hidden = false;
    expect(getComputedStyle(el).display).not.toBe('none');
    expect(el.shadowRoot!.querySelector('a')?.textContent).toBe(brand.creditName);
  });

  it('uses a page template in place of the markup', async () => {
    document.head.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="credit"><a data-field="url" data-attr="href"><span data-field="name"></span></a></template>`);
    const el = await credit();
    expect(el.shadowRoot!.querySelector('p')).toBeNull();
    expect(el.shadowRoot!.querySelector('a')?.textContent).toBe(brand.creditName);
    await expectNoAxeViolations(el);
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await credit());
  });
});
