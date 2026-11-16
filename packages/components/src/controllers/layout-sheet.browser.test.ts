import { brand } from '@starches/contracts';
import type { LitElement } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import '../components/record/accordion/accordion.js';
import '../components/search/result-card/result-card.js';
import type { Accordion } from '../components/record/accordion/accordion.js';
import type { ResultCard } from '../components/search/result-card/result-card.js';
import '../components/layout/breadcrumbs/breadcrumbs.js';
import '../components/layout/credit/credit.js';
import '../components/layout/notice/notice.js';
import '../components/layout/page-header/page-header.js';
import '../components/layout/site-footer/site-footer.js';
import '../components/layout/site-header/site-header.js';
import '../components/layout/skip-link/skip-link.js';
import '../components/search/map-popup/map-popup.js';
import '../components/search/result-count/result-count.js';
import '../components/search/result-pager/result-pager.js';
import '../components/search/search-trail/search-trail.js';

function styleOnlyTemplate(name: string, css: string): void {
  const template = document.createElement('template');
  template.setAttribute(`data-${brand.slug}`, name);
  template.innerHTML = `<style>${css}</style>`;
  document.body.append(template);
}

async function mount<T extends HTMLElement & { updateComplete: Promise<boolean> }>(name: string): Promise<T> {
  const el = document.createElement(`${brand.elementPrefix}-${name}`) as T;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('LayoutSheet', () => {
  it("adopts the page template's sheet after the component's own styles, so it wins a tie", async () => {
    styleOnlyTemplate('result-card', 'h3 { margin: 7px; }');
    const card = await mount<ResultCard>('result-card');
    const sheets = card.shadowRoot!.adoptedStyleSheets;
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.at(-1)!.cssRules[0].cssText).toBe('h3 { margin: 7px; }');
    expect(getComputedStyle(card.shadowRoot!.querySelector('h3')!).marginTop).toBe('7px');
  });

  it('adopts the sheet once however often the element reconnects', async () => {
    styleOnlyTemplate('accordion', 'summary { padding: 9px; }');
    const accordion = await mount<Accordion>('accordion');
    const summary = accordion.shadowRoot!.querySelector('summary')!;
    expect(getComputedStyle(summary).paddingTop).toBe('9px');
    const count = accordion.shadowRoot!.adoptedStyleSheets.length;

    accordion.remove();
    document.body.append(accordion);
    accordion.remove();
    document.body.append(accordion);
    expect(accordion.shadowRoot!.adoptedStyleSheets).toHaveLength(count);
  });

  it.each([
    'breadcrumbs', 'credit', 'map-popup', 'notice', 'page-header', 'result-count',
    'result-pager', 'search-trail', 'site-footer', 'site-header', 'skip-link',
  ])("%s adopts the page template's sheet last", async (name) => {
    styleOnlyTemplate(name, ':host { outline-offset: 7px; }');
    const el = await mount<LitElement>(name);
    expect(el.shadowRoot!.adoptedStyleSheets.at(-1)!.cssRules[0].cssText).toBe(':host { outline-offset: 7px; }');
    expect(getComputedStyle(el).outlineOffset).toBe('7px');
  });
});
