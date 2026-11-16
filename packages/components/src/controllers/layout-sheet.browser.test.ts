import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import '../components/record/accordion/accordion.js';
import '../components/search/result-card/result-card.js';
import type { Accordion } from '../components/record/accordion/accordion.js';
import type { ResultCard } from '../components/search/result-card/result-card.js';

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
});
