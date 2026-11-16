import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './breadcrumbs.js';
import type { Breadcrumbs } from './breadcrumbs.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-breadcrumbs`;
const trail = [{ label: 'Search', url: '/' }, { label: 'Places', url: '/places/' }, { label: 'Quill Mill' }];

async function crumbs(): Promise<Breadcrumbs> {
  document.body.insertAdjacentHTML('beforeend', `<${tag} trail='${JSON.stringify(trail)}'></${tag}>`);
  const el = document.querySelector(tag) as Breadcrumbs;
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('breadcrumbs', () => {
  it('is a labelled navigation landmark with a link per earlier page and the current page marked', async () => {
    const root = (await crumbs()).shadowRoot!;
    expect(root.querySelector('nav')?.getAttribute('aria-label')).toBe('Breadcrumb');
    const links = [...root.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([['Search', '/'], ['Places', '/places/']]);
    const current = root.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe('Quill Mill');
    expect(current[0].querySelector('a')).toBeNull();
  });

  it('drops a link with an unsafe scheme', async () => {
    document.body.insertAdjacentHTML('beforeend', `<${tag} trail='[{"label":"Bad","url":"javascript:alert(1)"},{"label":"Here"}]'></${tag}>`);
    const el = document.querySelector(tag) as Breadcrumbs;
    await el.updateComplete;
    const link = el.shadowRoot!.querySelector('a')!;
    expect(link.textContent).toBe('Bad');
    expect(link.hasAttribute('href')).toBe(false);
  });

  it('uses a page template in place of the markup, bound to its label and the current page', async () => {
    document.head.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="breadcrumbs"><nav data-field="label" data-attr="aria-label"><b data-field="current.label"></b></nav></template>`);
    const root = (await crumbs()).shadowRoot!;
    expect(root.querySelector('ol')).toBeNull();
    expect(root.querySelector('nav')!.getAttribute('aria-label')).toBe('Breadcrumb');
    expect(root.querySelector('b')!.textContent).toBe('Quill Mill');
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await crumbs());
  });
});
