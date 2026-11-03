import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import '../src/site-header.js';
import type { SiteHeader } from '../src/site-header.js';
import { expectNoAxeViolations } from './axe.js';

const tag = `${brand.elementPrefix}-site-header`;
const links = [{ label: 'Search the map', url: '/' }, { label: 'About', url: '/about/' }];

async function header(attributes = `name="Ravensfold Heritage Records" links='${JSON.stringify(links)}'`, children = ''): Promise<SiteHeader> {
  document.body.insertAdjacentHTML('beforeend', `<${tag} ${attributes}>${children}</${tag}>`);
  const el = document.querySelector(tag) as SiteHeader;
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('site header', () => {
  it('is the banner, with the site name linking home and the main navigation from links', async () => {
    const root = (await header()).shadowRoot!;
    const home = root.querySelector('header a[part="home"]')!;
    expect(home.textContent).toBe('Ravensfold Heritage Records');
    expect(home.getAttribute('href')).toBe('/');
    const nav = root.querySelector('nav')!;
    expect(nav.getAttribute('aria-label')).toBe('Main');
    expect([...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Search the map', '/'], ['About', '/about/']]);
  });

  it('shows the logo, with the site name as its alternative text, in place of the name', async () => {
    const root = (await header('name="Ravensfold" logo="/logo.svg"')).shadowRoot!;
    const img = root.querySelector('a[part="home"] img')!;
    expect(img.getAttribute('src')).toBe('/logo.svg');
    expect(img.getAttribute('alt')).toBe('Ravensfold');
    expect(root.querySelector('nav')).toBeNull();
  });

  it('takes the site\'s own navigation in the nav slot', async () => {
    const el = await header('name="Ravensfold"', '<nav slot="nav" aria-label="Site"><a href="/x/">Mine</a></nav>');
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="nav"]')!;
    expect(slot.assignedElements().map((n) => n.textContent)).toEqual(['Mine']);
  });

  it('renders a light-DOM site override in the page, where the page\'s styles reach it', async () => {
    document.head.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="site-header"><style>.masthead { display: flex; gap: 1rem; letter-spacing: 3px; } .masthead a { display: inline-block; min-block-size: 24px; min-inline-size: 24px; }</style><header class="masthead" data-light-dom><a class="brand" data-field="href" data-attr="href"><span data-field="name"></span></a><nav data-field="navLabel" data-attr="aria-label"><a data-each="links" data-field="url" data-attr="href"><span data-field="label"></span></a></nav></header></template>`);
    const el = await header();
    expect(el.shadowRoot).toBeNull();
    const masthead = el.querySelector('header.masthead')!;
    expect(masthead.querySelector('.brand')?.textContent).toBe('Ravensfold Heritage Records');
    expect([...masthead.querySelectorAll('nav a')].map((a) => a.textContent)).toEqual(['Search the map', 'About']);
    expect(masthead.querySelector('nav')?.getAttribute('aria-label')).toBe('Main');
    expect(getComputedStyle(masthead).letterSpacing).toBe('3px');
    await expectNoAxeViolations(el);
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await header());
  });
});
