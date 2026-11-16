import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './result-card.js';
import type { ResultCard } from '../../../index.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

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
  document.body.replaceChildren();
});

describe('result-card', () => {
  it('registers <elementPrefix>-result-card from brand', () => {
    expect(customElements.get(tag)).toBeDefined();
  });

  it('renders the default markup with parts', async () => {
    const root = (await card()).shadowRoot!;
    const link = root.querySelector('h3 a')!;
    expect(link.textContent).toBe('Old Mill');
    expect(link.getAttribute('href')).toBe(data.url);
    expect(root.querySelector('img')?.getAttribute('alt')).toBe('The mill');
    expect(root.querySelector('strong')?.textContent).toBe('fine');
    for (const part of ['card', 'title', 'image', 'excerpt']) {
      expect(root.querySelector(`[part~="${part}"]`), part).not.toBeNull();
    }
  });

  it('renders no image without a thumbnailUrl', async () => {
    const root = (await card({ title: 'x', url: '/x' })).shadowRoot!;
    expect(root.querySelector('h3 a')?.textContent).toBe('x');
    expect(root.querySelector('img')).toBeNull();
  });

  it('passes axe with the default markup', async () => {
    await expectNoAxeViolations(await card());
  });

  it('lets a site style a part from outside', async () => {
    const style = document.createElement('style');
    style.textContent = `${tag}::part(title) { color: rgb(9, 8, 7); }`;
    document.head.append(style);
    const el = await card();
    const color = getComputedStyle(el.shadowRoot!.querySelector('h3')!).color;
    style.remove();
    expect(color).toBe('rgb(9, 8, 7)');
  });

  it('takes the gap from a site design token', async () => {
    const el = await card();
    el.style.setProperty(`${brand.cssPrefix}-card-gap`, '13px');
    expect(getComputedStyle(el.shadowRoot!.querySelector('article')!).rowGap).toBe('13px');
  });
});
