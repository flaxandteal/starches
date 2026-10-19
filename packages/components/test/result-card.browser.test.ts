import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { clearOverrides, definePlain, getStructureSheet, registerOverride, type ResultCard } from '../src/index.js';
import { expectNoAxeViolations } from './axe.js';

const tag = `${brand.elementPrefix}-result-card`;
const data = {
  title: 'Old Mill',
  url: 'https://example.org/mill',
  excerpt: 'A **fine** mill',
  thumbnailUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
  thumbnailAltText: 'The mill',
  status: 'listed',
};

async function card(over: Record<string, unknown> = data): Promise<ResultCard> {
  const el = document.createElement(tag) as ResultCard;
  el.data = over;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  clearOverrides();
  document.body.replaceChildren();
});

describe('result-card', () => {
  it('registers <elementPrefix>-result-card from brand', () => {
    expect(customElements.get(tag)).toBeDefined();
  });

  it('renders the default markup', async () => {
    const root = (await card()).shadowRoot!;
    const link = root.querySelector('h3 a')!;
    expect(link.textContent).toBe('Old Mill');
    expect(link.getAttribute('href')).toBe(data.url);
    expect(root.querySelector('img')?.getAttribute('alt')).toBe('The mill');
    expect(root.querySelector('strong')?.textContent).toBe('fine');
  });

  it('renders no image without a thumbnailUrl', async () => {
    const root = (await card({ title: 'x', url: '/x' })).shadowRoot!;
    expect(root.querySelector('h3 a')?.textContent).toBe('x');
    expect(root.querySelector('img')).toBeNull();
  });

  it('uses a registered override template', async () => {
    registerOverride('result-card', { html: '<section class="mine" data-field="title"></section>' });
    const root = (await card()).shadowRoot!;
    expect(root.querySelector('section.mine')?.textContent).toBe('Old Mill');
    expect(root.querySelector('article')).toBeNull();
  });

  it('uses a <template data-<slug>> in the document when nothing is registered', async () => {
    const template = document.createElement('template');
    template.setAttribute(`data-${brand.slug}`, 'result-card');
    template.innerHTML = '<p class="page" data-field="title"></p>';
    document.body.append(template);
    const root = (await card()).shadowRoot!;
    expect(root.querySelector('p.page')?.textContent).toBe('Old Mill');
  });

  it('binds a site-added meta key', async () => {
    registerOverride('result-card', { html: '<h3 data-field="title"></h3><em data-field="status"></em>' });
    const root = (await card()).shadowRoot!;
    expect(root.querySelector('em')?.textContent).toBe('listed');
  });

  it('keeps the structure stylesheet with a design override', async () => {
    registerOverride('result-card', {
      html: '<h3 data-field="title"></h3>',
      css: 'h3 { color: rgb(1, 2, 3); }',
    });
    const el = await card();
    const sheets = el.shadowRoot!.adoptedStyleSheets;
    expect(sheets[0]).toBe(getStructureSheet());
    expect(sheets).toHaveLength(2);
    expect(getComputedStyle(el.shadowRoot!.querySelector('h3')!).color).toBe('rgb(1, 2, 3)');
  });

  it('uses a <link> for an href override', async () => {
    registerOverride('result-card', { href: '/design.css' });
    const el = await card();
    expect(el.shadowRoot!.querySelector('link[rel="stylesheet"]')?.getAttribute('href')).toBe('/design.css');
    expect(el.shadowRoot!.adoptedStyleSheets).toEqual([getStructureSheet()]);
  });

  it('definePlain registers a new presentational element', async () => {
    registerOverride('badge', { html: '<span data-field="label"></span>' });
    definePlain('badge');
    definePlain('badge');
    const el = document.createElement(`${brand.elementPrefix}-badge`) as HTMLElement & { data: unknown; updateComplete: Promise<boolean> };
    el.data = { label: 'new' };
    document.body.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('span')?.textContent).toBe('new');
  });

  it('passes axe with the default markup', async () => {
    await expectNoAxeViolations(await card());
  });

  it('passes axe with an override', async () => {
    registerOverride('result-card', {
      html: '<article><h3><a data-field="url" data-attr="href"><span data-field="title"></span></a></h3></article>',
    });
    await expectNoAxeViolations(await card());
  });
});
