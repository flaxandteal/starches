import { brand } from '@starches/contracts';
import { userEvent } from '@vitest/browser/context';
import type { RenderedPage } from '@starches/templates/runtime/render-plan.js';
import { afterEach, describe, expect, it } from 'vitest';
import '../src/asset-page.js';
import type { AssetPage } from '../src/asset-page.js';
import type { AssetRecord } from '../src/context.js';
import '../src/record-tabs.js';
import type { RecordSection } from '../src/record-section.js';
import type { RecordTabs } from '../src/record-tabs.js';
import { expectNoAxeViolations } from './axe.js';

const group = (title: string, label: string, text: string) => ({
  type: 'group' as const, title, rows: [[{ type: 'field' as const, label, values: [{ text, kind: 'text' as const }] }]],
});

const content: RenderedPage = {
  title: [],
  intro: [],
  sections: [
    { title: 'Asset Overview', blocks: [group('Names', 'Place Name', 'Old Mill')] },
    { title: 'Asset Location', blocks: [group('Address', 'Suburb', 'Millton')] },
    { title: 'Asset Further Information', blocks: [group('Style', 'Cultural Period', 'Georgian')] },
  ],
};

const record = (withContent = true): AssetRecord => ({
  id: 'r', graphId: 'g', title: 'Old Mill', publicView: true, nodes: new Map(), images: [], content: withContent ? content : undefined,
});
const pageTag = `${brand.elementPrefix}-asset-page`;
const tabsTag = `${brand.elementPrefix}-record-tabs`;
const sectionTag = `${brand.elementPrefix}-record-section`;

type Updating = HTMLElement & { updateComplete: Promise<boolean> };

// Waits down the shadow trees: record-section, then its section, then the section's groups.
async function settle(root: ParentNode): Promise<void> {
  const elements = [...root.querySelectorAll<Updating>('*')].filter((el) => el.tagName.includes('-'));
  await Promise.all(elements.map((el) => el.updateComplete));
  for (const el of elements) if (el.shadowRoot) await settle(el.shadowRoot);
}

async function mount(inner: string, rec: AssetRecord): Promise<void> {
  document.body.innerHTML = `<${pageTag}><h1>Old Mill</h1>${inner}</${pageTag}>`;
  document.querySelector<AssetPage>(pageTag)!.record = rec;
  await settle(document);
}

// The text a reader gets from an element, through every shadow root below it.
function deepText(node: Node): string {
  const own = node instanceof Element && node.shadowRoot ? deepText(node.shadowRoot) : '';
  const children = [...node.childNodes].map((child) => (child.nodeType === Node.TEXT_NODE ? child.textContent : deepText(child))).join(' ');
  return `${own} ${children}`.replace(/\s+/g, ' ').trim();
}

const tabsRoot = () => document.querySelector<RecordTabs>(tabsTag)!.shadowRoot!;
const tabs = () => [...tabsRoot().querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const panels = () => [...tabsRoot().querySelectorAll<HTMLElement>('[role="tabpanel"]')];

afterEach(() => {
  document.body.replaceChildren();
});

describe('record tabs', () => {
  it('has one tab and panel per section, the first selected and the only tab stop', async () => {
    await mount(`<${tabsTag}></${tabsTag}>`, record());
    expect(tabs().map((tab) => tab.textContent!.trim())).toEqual(['Asset Overview', 'Asset Location', 'Asset Further Information']);
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(panels().map((panel) => panel.hidden)).toEqual([false, true, true]);
    const names = panels().map((panel) => panel.querySelector<RecordSection>(sectionTag)!.name);
    expect(names).toEqual(['asset-overview', 'asset-location', 'asset-further-information']);
    expect(deepText(panels()[0])).toContain('Place Name Old Mill');
    expect(deepText(panels()[2])).toContain('Cultural Period Georgian');
  });

  it('moves with the arrow keys, Home and End, wrapping at the ends', async () => {
    await mount(`<${tabsTag}></${tabsTag}>`, record());
    const selected = () => tabs().findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    const press = async (key: string) => {
      await userEvent.keyboard(`{${key}}`);
      await settle(document);
    };
    tabs()[0].focus();
    await press('ArrowRight');
    expect(selected()).toBe(1);
    expect(tabsRoot().activeElement).toBe(tabs()[1]);
    expect(panels().map((panel) => panel.hidden)).toEqual([true, false, true]);
    await press('End');
    expect(selected()).toBe(2);
    await press('ArrowRight');
    expect(selected()).toBe(0);
    await press('ArrowLeft');
    expect(selected()).toBe(2);
    await press('Home');
    expect(selected()).toBe(0);
    expect(tabsRoot().activeElement).toBe(tabs()[0]);
  });

  it('selects a tab on click', async () => {
    await mount(`<${tabsTag}></${tabsTag}>`, record());
    tabs()[1].click();
    await settle(document);
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(panels()[1].hidden).toBe(false);
  });

  it('passes axe', async () => {
    await mount(`<${tabsTag} label="Record"></${tabsTag}>`, record());
    await expectNoAxeViolations(document.body);
  });

  it('shows the notice when the model has no page plan', async () => {
    await mount(`<${tabsTag} empty-label="No page for this record"></${tabsTag}>`, record(false));
    expect(tabs()).toHaveLength(0);
    const notice = tabsRoot().querySelector(`${brand.elementPrefix}-notice`)!;
    expect(notice.shadowRoot!.querySelector('[role="status"]')!.textContent).toContain('No page for this record');
  });
});

describe('record section', () => {
  it('draws the named section on its own, outside the tabs', async () => {
    await mount(`<${sectionTag} name="asset-location"></${sectionTag}>`, record());
    const text = deepText(document.querySelector(sectionTag)!);
    expect(text).toContain('Asset Location');
    expect(text).toContain('Suburb Millton');
    expect(text).not.toContain('Old Mill');
  });

  it('draws nothing for a name the plan does not have', async () => {
    await mount(`<${sectionTag} name="missing"></${sectionTag}>`, record());
    expect(document.querySelector(sectionTag)!.shadowRoot!.childElementCount).toBe(0);
  });
});

describe('light-DOM page templates', () => {
  const groupTag = `${brand.elementPrefix}-nodegroup`;

  afterEach(() => {
    document.head.querySelectorAll(`template[data-${brand.slug}], style[data-test]`).forEach((el) => el.remove());
    document.adoptedStyleSheets = [];
  });

  it('draw the section and its groups in the page, where the page and template sheets reach them', async () => {
    document.head.insertAdjacentHTML('beforeend', `
      <style data-test>.group-title { color: rgb(1, 2, 3); }</style>
      <template data-${brand.slug}="section"><div class="groups" data-light-dom><${groupTag} data-each="blocks" data-if="rows" data-field="." data-pass></${groupTag}></div></template>
      <template data-${brand.slug}="nodegroup"><style>.value { letter-spacing: 3px; }</style><details open data-light-dom><summary class="group-title" data-field="title"></summary><p data-each="rows.0.items" class="value"><b data-field="label"></b> <span data-each="values" data-field="text"></span></p></details></template>`);
    await mount(`<${sectionTag} name="asset-location"></${sectionTag}>`, record());

    const recordSection = document.querySelector(sectionTag)!;
    expect(recordSection.shadowRoot).toBeNull();
    const title = recordSection.querySelector<HTMLElement>('.groups .group-title')!;
    expect(title.textContent).toBe('Address');
    expect(getComputedStyle(title).color).toBe('rgb(1, 2, 3)');
    const value = recordSection.querySelector<HTMLElement>('.value')!;
    expect(value.textContent).toBe('Suburb Millton');
    expect(getComputedStyle(value).letterSpacing).toBe('3px');
  });
});
