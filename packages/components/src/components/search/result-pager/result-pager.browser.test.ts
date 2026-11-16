import { brand } from '@starches/contracts';
import { commands } from '@vitest/browser/context';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import '../../record/asset-page/asset-page.js';
import './result-pager.js';
import type { AssetPage } from '../../record/asset-page/asset-page.js';
import type { AssetNavigation, AssetRecord } from '../../../context/record.js';
import type { ResultPager } from './result-pager.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const pageTag = `${brand.elementPrefix}-asset-page`;
const pagerTag = `${brand.elementPrefix}-result-pager`;
const sheet = new CSSStyleSheet();
const trail = { filters: {}, area: false, backHref: '/' };

function record(navigation?: AssetNavigation): AssetRecord {
  return { id: 'r', graphId: 'g', title: 'Mill', publicView: true, markdown: '', nodes: new Map(), images: [], navigation };
}

const middle: AssetNavigation = { position: 2, total: 10, prevHref: '/asset?slug=a', nextHref: '/asset?slug=c', trail };

async function mount(navigation: AssetNavigation | undefined, pagerHtml = `<${pagerTag}></${pagerTag}>`): Promise<{ page: AssetPage; pager: ResultPager }> {
  document.body.innerHTML = `<${pageTag}>${pagerHtml}</${pageTag}>`;
  const page = document.querySelector<AssetPage>(pageTag)!;
  const pager = document.querySelector<ResultPager>(pagerTag)!;
  page.record = record(navigation);
  await page.updateComplete;
  await pager.updateComplete;
  return { page, pager };
}

const root = (pager: ResultPager) => pager.shadowRoot!;

beforeAll(async () => {
  const built = (await commands.builtTokens()) as unknown as { css: string };
  sheet.replaceSync(built.css);
  document.adoptedStyleSheets = [sheet];
});

afterAll(() => {
  document.adoptedStyleSheets = [];
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('result-pager', () => {
  it('renders default links and the position from the provided record', async () => {
    const { pager } = await mount(middle);
    expect(root(pager).querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('/asset?slug=a');
    expect(root(pager).querySelector('a[rel="next"]')?.getAttribute('href')).toBe('/asset?slug=c');
    expect(root(pager).querySelector('p')?.textContent).toBe('Result 2 of 10');
    expect(root(pager).querySelector('[aria-live]')).toBeNull();
    await expectNoAxeViolations(pager);
  });

  it('gives slotted links their href and rel and keeps their classes', async () => {
    const { pager } = await mount(middle, `<${pagerTag}><a slot="prev" href="#" class="btn">Back one</a><a slot="next" href="#" class="btn">On</a></${pagerTag}>`);
    const prev = pager.querySelector<HTMLAnchorElement>('a[slot="prev"]')!;
    const next = pager.querySelector<HTMLAnchorElement>('a[slot="next"]')!;
    expect(prev.getAttribute('href')).toBe('/asset?slug=a');
    expect(prev.rel).toBe('prev');
    expect(next.getAttribute('href')).toBe('/asset?slug=c');
    expect(next.rel).toBe('next');
    expect(prev.className).toBe('btn');
    expect(root(pager).querySelector<HTMLSlotElement>('slot[name="prev"]')!.assignedElements()).toEqual([prev]);
  });

  it('shows plain text, no link and no focusable placeholder, for a missing neighbour', async () => {
    const slotted = `<${pagerTag}><a slot="prev" href="#">Previous</a><a slot="next" href="#">Next</a></${pagerTag}>`;
    const first = (await mount({ ...middle, position: 1, prevHref: undefined }, slotted)).pager;
    expect(root(first).querySelector('a[rel="prev"]')).toBeNull();
    expect(root(first).querySelector('slot[name="prev"]')).toBeNull();
    expect(root(first).querySelector('.missing')?.textContent).toBe('Previous');
    expect(first.querySelector<HTMLSlotElement>('a[slot="prev"]')!.assignedSlot).toBeNull();
    expect(first.querySelector('a[slot="next"]')?.getAttribute('href')).toBe('/asset?slug=c');

    const last = (await mount({ ...middle, position: 10, nextHref: undefined })).pager;
    expect(root(last).querySelector('a[rel="next"]')).toBeNull();
    expect(root(last).querySelector('a[rel="prev"]')).not.toBeNull();
    expect(root(last).querySelector('.missing')?.textContent).toBe('Next');
  });

  it('renders nothing without a search context', async () => {
    const { pager } = await mount({ trail });
    expect(root(pager).querySelector('nav')).toBeNull();
    const none = (await mount(undefined)).pager;
    expect(root(none).querySelector('nav')).toBeNull();
  });

  it('updates when the record changes', async () => {
    const { page, pager } = await mount(middle);
    page.record = record({ ...middle, position: 3 });
    await page.updateComplete;
    await pager.updateComplete;
    expect(root(pager).querySelector('p')?.textContent).toBe('Result 3 of 10');
  });

  it('names each landmark from its label attribute', async () => {
    document.body.innerHTML = `<${pageTag}><${pagerTag}></${pagerTag}><${pagerTag} label="More results"></${pagerTag}></${pageTag}>`;
    const page = document.querySelector<AssetPage>(pageTag)!;
    page.record = record(middle);
    await page.updateComplete;
    const [top, bottom] = [...document.querySelectorAll<ResultPager>(pagerTag)];
    await Promise.all([top.updateComplete, bottom.updateComplete]);
    expect(root(top).querySelector('nav')?.getAttribute('aria-label')).toBe('Search results');
    expect(root(bottom).querySelector('nav')?.getAttribute('aria-label')).toBe('More results');
    await expectNoAxeViolations(page);
  });

  it('has targets of at least 24 by 24 px', async () => {
    const { pager } = await mount(middle);
    const links = root(pager).querySelectorAll('a');
    expect(links).toHaveLength(2);
    for (const link of links) {
      const box = link.getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }
  });
});
