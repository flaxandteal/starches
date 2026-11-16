import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { definePageComponents, type ResultCard } from '../src/index.js';
import '../src/components/search/result-card/result-card.js';
import { expectNoAxeViolations } from './axe.js';

const tag = `${brand.elementPrefix}-result-card`;

function pageTemplate(name: string, markup: string): HTMLTemplateElement {
  const template = document.createElement('template');
  template.setAttribute(`data-${brand.slug}`, name);
  template.innerHTML = markup;
  document.body.append(template);
  return template;
}

async function card(data: Record<string, unknown> = { title: 'Old Mill', url: '/mill', status: 'listed' }): Promise<ResultCard> {
  const el = document.createElement(tag) as ResultCard;
  el.data = data;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const mine = `<style>h3 { color: rgb(1, 2, 3); }</style>
<article><h3><a data-field="url" data-attr="href"><span data-field="title"></span></a></h3><em data-field="status"></em></article>`;

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll('meta[http-equiv]').forEach(meta => meta.remove());
});

describe('page template', () => {
  it('replaces the default markup and binds data-field', async () => {
    pageTemplate('result-card', mine);
    const root = (await card()).shadowRoot!;
    expect(root.querySelector('h3 span')?.textContent).toBe('Old Mill');
    expect(root.querySelector('em')?.textContent).toBe('listed');
    expect(root.querySelector('h3 a')?.getAttribute('href')).toBe('/mill');
    expect(root.querySelector('img')).toBeNull();
  });

  it('applies its style inside the card only, and not as a <style> element', async () => {
    pageTemplate('result-card', mine);
    const outside = document.createElement('h3');
    document.body.append(outside);
    const el = await card();
    expect(getComputedStyle(el.shadowRoot!.querySelector('h3')!).color).toBe('rgb(1, 2, 3)');
    expect(getComputedStyle(outside).color).not.toBe('rgb(1, 2, 3)');
    expect(el.shadowRoot!.querySelector('style')).toBeNull();
  });

  it('applies its style under a strict style-src policy', async () => {
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = "style-src 'self'";
    document.head.append(meta);
    pageTemplate('result-card', mine);
    const el = await card();
    expect(getComputedStyle(el.shadowRoot!.querySelector('h3')!).color).toBe('rgb(1, 2, 3)');
  });

  it('still applies the structure styles', async () => {
    pageTemplate('result-card', '<p class="sr-only">hidden</p>');
    const el = await card();
    expect(getComputedStyle(el.shadowRoot!.querySelector('p')!).position).toBe('absolute');
  });

  it('a template with only a style restyles the default markup', async () => {
    pageTemplate('result-card', '\n  <style>h3 { color: rgb(4, 5, 6); }</style>\n');
    const root = (await card()).shadowRoot!;
    expect(root.querySelector('h3 a')?.textContent).toBe('Old Mill');
    expect(getComputedStyle(root.querySelector('h3')!).color).toBe('rgb(4, 5, 6)');
  });

  it('keeps a script inside a template inert', async () => {
    pageTemplate('result-card', '<script>window.templateScriptRan = true;</script><p data-field="title"></p>');
    const root = (await card()).shadowRoot!;
    expect(root.querySelector('p')?.textContent).toBe('Old Mill');
    expect('templateScriptRan' in window).toBe(false);
  });

  it('passes axe', async () => {
    pageTemplate('result-card', mine);
    await expectNoAxeViolations(await card());
  });

  it('defines a new element that renders only its layout', async () => {
    pageTemplate('badge', '<span data-field="label"></span>');
    definePageComponents();
    definePageComponents();
    const el = document.createElement(`${brand.elementPrefix}-badge`) as HTMLElement & { data: unknown; updateComplete: Promise<boolean> };
    el.data = { label: 'new' };
    document.body.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('span')?.textContent).toBe('new');
  });
});

describe('site override with a stylesheet and view-on-map link', () => {
  const override = `<style>.card { display: flex; }</style>
<article class="card"><h3><a data-field="url" data-attr="href"><span data-field="title"></span></a></h3>
<a class="view-button" href="#" data-field="location" data-attr="data-location">View on map</a></article>`;

  it('renders the markup with the sheet adopted and the location bound', async () => {
    pageTemplate('result-card', override);
    const root = (await card({ title: 'Old Mill', url: '/mill', location: '[1,2]' })).shadowRoot!;
    expect(getComputedStyle(root.querySelector('.card')!).display).toBe('flex');
    expect(root.querySelector('a.view-button')?.getAttribute('data-location')).toBe('[1,2]');
    expect(root.querySelector('h3 span')?.textContent).toBe('Old Mill');
  });
});
