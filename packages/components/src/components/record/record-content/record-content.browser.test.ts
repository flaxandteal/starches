/// <reference types="vite/client" />
import { brand } from '@starches/contracts';
import { renderPlan, type PlanResource, type RenderedPage } from '@starches/templates/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import placeMarkdown from '/packages/builder/tests/golden/pages/place.md?raw';
import placeGraph from '/packages/fixtures/data/prebuild/graphs/resource_models/Place.json?raw';
import '../asset-page/asset-page.js';
import type { AssetPage } from '../asset-page/asset-page.js';
import type { AssetRecord } from '../../../context/record.js';
import './record-content.js';
import type { RecordContent } from './record-content.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const values: Record<string, string[]> = {
  name_value: ['Old Mill'],
  'addresses.street': ['1 Mill Lane'],
  'addresses.suburb': ['Millton'],
  'descriptions.description': ['A restored mill.'],
};

// Every path that repeats gets one tile, so each group renders one row.
const resource = {
  $: {
    getValuesAtPath: (path: string) => values[path] ?? [],
    wasmWrapper: { getValuesAtPath: () => ({ getAllValues: () => [{ tileId: 't1', sortorder: 0 }] }) },
  },
} as PlanResource;

// The template parser's frontmatter reader (gray-matter) is built for Node and only asks whether its input is a Buffer.
async function fixturePage(): Promise<RenderedPage> {
  const { parse, plan } = await import('@starches/templates');
  const global = globalThis as { Buffer?: unknown };
  global.Buffer = Object.assign(function () {}, { isBuffer: () => false, from: (text: string) => text });
  const { page, errors: parseErrors } = parse(placeMarkdown);
  expect(parseErrors).toEqual([]);
  delete global.Buffer;
  const { plan: planned, errors } = plan(page, JSON.parse(placeGraph));
  expect(errors).toEqual([]);
  return renderPlan(resource, planned);
}

const baseRecord: AssetRecord = { id: 'r', graphId: 'g', title: 'Old Mill', publicView: true, markdown: '', nodes: new Map(), images: [] };
const pageTag = `${brand.elementPrefix}-asset-page`;
const contentTag = `${brand.elementPrefix}-record-content`;

async function mount(record: AssetRecord): Promise<RecordContent> {
  document.body.innerHTML = `<${pageTag}><h1>Old Mill</h1><${contentTag}></${contentTag}></${pageTag}>`;
  const page = document.querySelector<AssetPage>(pageTag)!;
  page.record = record;
  const content = document.querySelector<RecordContent>(contentTag)!;
  await page.updateComplete;
  await content.updateComplete;
  const sections = [...content.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<boolean> }>(`${brand.elementPrefix}-section`)];
  await Promise.all(sections.map((s) => s.updateComplete));
  for (const s of sections) {
    await Promise.all([...s.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<boolean> }>(`${brand.elementPrefix}-nodegroup`)].map((g) => g.updateComplete));
  }
  return content;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('record content', () => {
  it('renders the plan as an h2 section with h3 groups and their values', async () => {
    const content = await mount({ ...baseRecord, content: await fixturePage() });
    const sections = content.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-section`);
    expect(sections).toHaveLength(1);
    const section = sections[0].shadowRoot!;
    expect(section.querySelector('h2')!.textContent).toBe('Overview');
    const groups = [...section.querySelectorAll(`${brand.elementPrefix}-nodegroup`)];
    expect(groups.map((g) => g.shadowRoot!.querySelector('h3')!.textContent!.trim())).toEqual(['Address', 'Summary']);
    const address = groups[0].shadowRoot!.textContent!;
    expect(address).toContain('1 Mill Lane');
    expect(address).toContain('Millton');
    expect(groups[1].shadowRoot!.textContent).toContain('A restored mill.');
  });

  it('renders nothing without content', async () => {
    const content = await mount(baseRecord);
    expect(content.shadowRoot!.querySelectorAll(`${brand.elementPrefix}-section`)).toHaveLength(0);
    expect(content.shadowRoot!.textContent!.trim()).toBe('');
  });

  it('passes axe', async () => {
    await mount({ ...baseRecord, content: await fixturePage() });
    await expectNoAxeViolations(document.body);
  });
});
