import { brand } from '@starches/contracts';
import { commands } from '@vitest/browser/context';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import '../../record/asset-page/asset-page.js';
import '../result-pager/result-pager.js';
import './search-trail.js';
import type { AssetPage } from '../../record/asset-page/asset-page.js';
import type { AssetNavigation, AssetRecord } from '../../../context/record.js';
import type { SearchTrail } from './search-trail.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const pageTag = `${brand.elementPrefix}-asset-page`;
const trailTag = `${brand.elementPrefix}-search-trail`;
const pagerTag = `${brand.elementPrefix}-result-pager`;
const sheet = new CSSStyleSheet();

function record(navigation?: AssetNavigation): AssetRecord {
  return { id: 'r', graphId: 'g', title: 'Mill', publicView: true, markdown: '', nodes: new Map(), images: [], navigation };
}

const full: AssetNavigation = {
  position: 2,
  total: 10,
  prevHref: '/asset?slug=a',
  nextHref: '/asset?slug=c',
  trail: { term: 'mill', filters: { type: ['Mill', 'Forge'] }, area: true, backHref: '/?searchTerm=mill' },
};

async function mount(navigation: AssetNavigation | undefined, inner = `<${trailTag}></${trailTag}>`): Promise<{ page: AssetPage; trail: SearchTrail }> {
  document.body.innerHTML = `<${pageTag}>${inner}</${pageTag}>`;
  const page = document.querySelector<AssetPage>(pageTag)!;
  const trail = document.querySelector<SearchTrail>(trailTag)!;
  page.record = record(navigation);
  await page.updateComplete;
  await trail.updateComplete;
  return { page, trail };
}

const items = (trail: SearchTrail) => [...trail.shadowRoot!.querySelectorAll('li')].map((li) => li.textContent?.trim());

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

describe('search-trail', () => {
  it('lists the term, filters and area with a link back', async () => {
    const { trail } = await mount(full);
    expect(items(trail)).toEqual(['Search: mill', 'Type: Mill, Forge', 'Area: Map selection applied']);
    expect(trail.shadowRoot!.querySelector('a')?.getAttribute('href')).toBe('/?searchTerm=mill');
    await expectNoAxeViolations(trail);
  });

  it('renders a term containing markup as literal text', async () => {
    const term = '<img src=x onerror="window.pwned=1">';
    const { trail } = await mount({ ...full, trail: { ...full.trail, term } });
    expect(trail.shadowRoot!.querySelector('img')).toBeNull();
    expect(items(trail)[0]).toBe(`Search: ${term}`);
  });

  it('gives a slotted back link its href and keeps its classes', async () => {
    const { trail } = await mount(full, `<${trailTag}><a slot="back" href="#" class="btn">Return</a></${trailTag}>`);
    const link = trail.querySelector<HTMLAnchorElement>('a[slot="back"]')!;
    expect(link.getAttribute('href')).toBe('/?searchTerm=mill');
    expect(link.className).toBe('btn');
    expect(trail.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="back"]')!.assignedElements()).toEqual([link]);
  });

  it('shows only the back link when there is no search', async () => {
    const { trail } = await mount({ trail: { filters: {}, area: false, backHref: '/' } });
    expect(trail.shadowRoot!.querySelector('a')?.textContent).toBe('Return to search');
    expect(trail.shadowRoot!.querySelector('ul')).toBeNull();
  });

  it('renders nothing before a record arrives', async () => {
    const { trail } = await mount(undefined);
    expect(trail.shadowRoot!.querySelector('nav')).toBeNull();
  });

  it('follows the record when the provider replaces it, slotted link included', async () => {
    const { page, trail } = await mount(full, `<${trailTag}><a slot="back" href="#">Return</a></${trailTag}>`);
    page.record = record({ ...full, trail: { ...full.trail, term: 'forge', backHref: '/?searchTerm=forge' } });
    await page.updateComplete;
    await trail.updateComplete;
    expect(items(trail)[0]).toBe('Search: forge');
    expect(trail.querySelector('a[slot="back"]')!.getAttribute('href')).toBe('/?searchTerm=forge');
  });

  it('has a target of at least 24 by 24 px', async () => {
    const { trail } = await mount(full);
    const box = trail.shadowRoot!.querySelector('a')!.getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  });

  it('sits beside a pager as a differently named landmark, in tab order trail, prev, next', async () => {
    const inner = `<${trailTag}></${trailTag}><${pagerTag}></${pagerTag}>`;
    const { page } = await mount(full, inner);
    const pager = document.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>(pagerTag)!;
    await pager.updateComplete;
    const trail = document.querySelector<SearchTrail>(trailTag)!;
    const names = [trail, pager].map((el) => el.shadowRoot!.querySelector('nav')?.getAttribute('aria-label'));
    expect(names[0]).toBeTruthy();
    expect(names[1]).toBeTruthy();
    expect(names[0]).not.toBe(names[1]);
    const hrefs = [trail, pager].flatMap((el) => [...el.shadowRoot!.querySelectorAll('a')].map((a) => a.getAttribute('href')));
    expect(hrefs).toEqual(['/?searchTerm=mill', '/asset?slug=a', '/asset?slug=c']);
    await expectNoAxeViolations(page);
  });
});
