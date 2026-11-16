import { createSiteInstance } from '@starches/core';
import { brand } from '@starches/contracts';
import type { Relation } from '@starches/ros-madair';
import { userEvent } from '@vitest/browser/context';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../asset-page/asset-page.js';
import type { AssetPage } from '../asset-page/asset-page.js';
import { provideInstance } from '../../../context/instance.js';
import type { AssetRecord } from '../../../context/record.js';
import './relations.js';
import type { Relations } from './relations.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const record = (publicView: boolean): AssetRecord => ({
  id: 'r1', graphId: 'g1', title: 'Old Mill', publicView, markdown: '', nodes: new Map(), images: [],
});

const rel = (over: Partial<Relation>): Relation => ({
  predicate: 'has part', resourceId: 'x', slug: 'a-slug', name: 'Related thing', direction: 'outgoing', graphId: 'g2', ...over,
});

const relations = [
  rel({}),
  rel({ slug: 'b slug', name: 'Other thing', direction: 'incoming' }),
  rel({ predicate: 'near', slug: 'c', name: 'Neighbour', modelName: 'Barn' }),
];

// The element renders in light DOM, so target size and spacing come from the theme.
const theme = document.createElement('style');
theme.textContent = 'summary { display: block; min-height: 24px; padding: 4px 0; }';
document.head.append(theme);

afterEach(() => {
  document.body.replaceChildren();
});

async function mount(related: () => Promise<Relation[]>, publicView = false) {
  const instance = createSiteInstance();
  const provider = { related: vi.fn(related) };
  instance.provide('relations', provider);
  instance.provide('modelName', (id: string) => (id === 'g2' ? 'Building' : undefined));
  provideInstance(document.body, instance);
  document.body.innerHTML = `<${brand.elementPrefix}-asset-page><${brand.elementPrefix}-relations label="Related"></${brand.elementPrefix}-relations></${brand.elementPrefix}-asset-page>`;
  const page = document.querySelector<AssetPage>(`${brand.elementPrefix}-asset-page`)!;
  const el = document.querySelector<Relations>(`${brand.elementPrefix}-relations`)!;
  page.record = record(publicView);
  await el.updateComplete;
  await vi.waitFor(() => expect(el.querySelector('.related-resources-banner__spinner')).toBeNull());
  return { el, provider };
}

describe('relations', () => {
  it('fetches once for the record and renders a disclosure per relationship', async () => {
    const { el, provider } = await mount(async () => relations);
    expect(provider.related).toHaveBeenCalledTimes(1);
    expect(provider.related).toHaveBeenCalledWith('r1');
    const groups = [...el.querySelectorAll('details')];
    expect(groups.map((g) => g.querySelector('summary')!.textContent)).toEqual(['has part (2)', 'near (1)']);
    expect(el.textContent).toContain('Related (3)');
    expect(groups[0].querySelectorAll('li')).toHaveLength(2);
    expect(groups[0].textContent).toContain('Building');
    expect(groups[1].textContent).toContain('Barn');
  });

  it('links with full=true outside the public view only', async () => {
    const outside = await mount(async () => relations);
    expect([...outside.el.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['?slug=a-slug&full=true', '?slug=b%20slug&full=true', '?slug=c&full=true']);
    const inside = await mount(async () => relations, true);
    expect(inside.el.querySelector('a')!.getAttribute('href')).toBe('?slug=a-slug');
  });

  it('renders nothing for no relations', async () => {
    const { el } = await mount(async () => []);
    expect(el.children).toHaveLength(0);
  });

  it('renders nothing and does not throw when the provider fails', async () => {
    const { el } = await mount(() => Promise.reject(new Error('boom')));
    expect(el.children).toHaveLength(0);
  });

  it('shows a named spinner while the fetch is pending', async () => {
    let finish!: (r: Relation[]) => void;
    const instance = createSiteInstance();
    instance.provide('relations', { related: () => new Promise<Relation[]>((r) => (finish = r)) });
    instance.provide('modelName', undefined);
    provideInstance(document.body, instance);
    document.body.innerHTML = `<${brand.elementPrefix}-asset-page><${brand.elementPrefix}-relations></${brand.elementPrefix}-relations></${brand.elementPrefix}-asset-page>`;
    document.querySelector<AssetPage>(`${brand.elementPrefix}-asset-page`)!.record = record(false);
    const el = document.querySelector<Relations>(`${brand.elementPrefix}-relations`)!;
    await vi.waitFor(() => expect(el.querySelector('[aria-label="Loading"]')).not.toBeNull());
    finish([]);
  });

  it('shows no spinner until the asset page has a record, then fetches for it', async () => {
    const instance = createSiteInstance();
    const provider = { related: vi.fn(async () => relations) };
    instance.provide('relations', provider);
    instance.provide('modelName', undefined);
    provideInstance(document.body, instance);
    document.body.innerHTML = `<${brand.elementPrefix}-asset-page><${brand.elementPrefix}-relations></${brand.elementPrefix}-relations></${brand.elementPrefix}-asset-page>`;
    const el = document.querySelector<Relations>(`${brand.elementPrefix}-relations`)!;
    await el.updateComplete;
    expect(el.querySelector('[aria-label="Loading"]')).toBeNull();
    expect(provider.related).not.toHaveBeenCalled();
    document.querySelector<AssetPage>(`${brand.elementPrefix}-asset-page`)!.record = record(true);
    await vi.waitFor(() => expect(el.querySelectorAll('details')).toHaveLength(2));
    expect(provider.related).toHaveBeenCalledWith('r1');
  });

  it('has no axe violations open or closed, and Enter opens a closed group', async () => {
    const { el } = await mount(async () => relations);
    await expectNoAxeViolations(el);
    const details = el.querySelector('details')!;
    details.open = false;
    await expectNoAxeViolations(el);
    expect(details.open).toBe(false);
    details.querySelector('summary')!.focus();
    await userEvent.keyboard('{Enter}');
    expect(details.open).toBe(true);
  });
});
