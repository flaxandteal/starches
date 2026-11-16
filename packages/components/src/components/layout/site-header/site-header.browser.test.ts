import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './site-header.js';
import type { SiteHeader } from './site-header.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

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

  const twoRows = `name="Ravensfold" links='${JSON.stringify([{ label: 'Home', url: '/' }])}' heading="Ravensfold register"`;

  it('has the name and navigation in its top row, and the register heading in a second row below', async () => {
    const root = (await header(twoRows)).shadowRoot!;
    const top = root.querySelector('div[part="top"]')!;
    const lower = root.querySelector('div[part="lower"]')!;
    expect(top.querySelector('a[part="home"]')!.textContent).toBe('Ravensfold');
    expect([...top.querySelectorAll('nav a')].map((a) => a.textContent)).toEqual(['Home']);
    expect(lower.querySelector('h1[part="heading"]')!.textContent).toBe('Ravensfold register');
    expect(lower.getBoundingClientRect().top).toBeGreaterThanOrEqual(top.getBoundingClientRect().bottom);
  });

  it('has no second row without a heading', async () => {
    const root = (await header()).shadowRoot!;
    expect(root.querySelector('div[part="top"]')).not.toBeNull();
    expect(root.querySelector('div[part="lower"]')).toBeNull();
  });

  it('makes the heading a link home, not a heading, from other pages', async () => {
    const root = (await header(`${twoRows} heading-href="/"`)).shadowRoot!;
    expect(root.querySelector('h1')).toBeNull();
    const link = root.querySelector('p[part="heading"] a')!;
    expect([link.textContent, link.getAttribute('href')]).toEqual(['Ravensfold register', '/']);
  });

  it('puts the page\'s own search, and its filters, in the second row', async () => {
    const el = await header(twoRows, '<div slot="search"><input id="search" aria-label="Search"><div id="filterContent">Filters</div></div>');
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('div[part="lower"] slot[name="search"]')!;
    expect(slot.assignedElements()[0].querySelector('#search')).not.toBeNull();
    const input = el.querySelector('#search')!.getBoundingClientRect();
    const filters = el.querySelector('#filterContent')!.getBoundingClientRect();
    expect(filters.top).toBeGreaterThanOrEqual(input.bottom);
    expect(el.shadowRoot!.querySelector('form')).toBeNull();
  });

  it('searches the home page for the searchTerm from a form when given search-href', async () => {
    const root = (await header(`${twoRows} search-href="/"`)).shadowRoot!;
    const form = root.querySelector<HTMLFormElement>('form[role="search"]')!;
    expect(form.getAttribute('action')).toBe('/');
    expect(form.method).toBe('get');
    const input = form.querySelector('input')!;
    expect(input.name).toBe('searchTerm');
    expect(form.querySelector(`label[for="${input.id}"]`)!.textContent).toBe('Search the records');
    await expectNoAxeViolations(root.host as HTMLElement);
  });

  it('places the search at the start, centre or end of the row', async () => {
    document.body.style.width = '1000px';
    const offsets: Record<string, number[]> = {};
    for (const position of ['start', 'center', 'end', 'sideways']) {
      const el = await header(`${twoRows} search-href="/" search-position="${position}"`);
      const row = el.shadowRoot!.querySelector('div[part="register"]')!.getBoundingClientRect();
      const search = el.shadowRoot!.querySelector('div[part="search"]')!.getBoundingClientRect();
      offsets[position] = [Math.round(search.left - row.left), Math.round(row.right - search.right)];
      el.remove();
    }
    document.body.style.width = '';
    const [startLeft, startRight] = offsets.start;
    expect(startRight).toBeGreaterThan(100);
    expect(Math.abs(offsets.center[0] - offsets.center[1])).toBeLessThanOrEqual(1);
    expect(offsets.center[0]).toBeGreaterThan(startLeft + 50);
    expect(offsets.end).toEqual([startRight, startLeft]);
    expect(offsets.sideways).toEqual(offsets.start);
  });

  it('keeps the search form inside a narrow row', async () => {
    document.body.style.width = '220px';
    const el = await header(`${twoRows} search-href="/"`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('div[part="register"]')!;
    const contentRight = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
    const button = el.shadowRoot!.querySelector('form button')!.getBoundingClientRect();
    document.body.style.width = '';
    expect(button.width).toBeGreaterThan(0);
    expect(button.right).toBeLessThanOrEqual(contentRight);
  });

  it('passes axe with both rows and the search', async () => {
    await expectNoAxeViolations(await header(`${twoRows} search-href="/"`));
  });
});
