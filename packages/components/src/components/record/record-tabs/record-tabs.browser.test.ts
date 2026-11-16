import { brand } from '@starches/contracts';
import { userEvent } from '@vitest/browser/context';
import type { RenderedPage } from '@starches/templates/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import '../asset-page/asset-page.js';
import type { AssetPage } from '../asset-page/asset-page.js';
import type { AssetRecord } from '../../../context/record.js';
import './record-tabs.js';
import type { RecordSection } from '../record-section/record-section.js';
import type { RecordTabs } from './record-tabs.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';
import { deepText, settle } from '../../../../test/dom.js';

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

async function mount(inner: string, rec: AssetRecord): Promise<void> {
  document.body.innerHTML = `<${pageTag}><h1>Old Mill</h1>${inner}</${pageTag}>`;
  document.querySelector<AssetPage>(pageTag)!.record = rec;
  await settle(document);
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

  it('leaves keys other than the arrows, Home and End to the browser', async () => {
    await mount(`<${tabsTag}></${tabsTag}>`, record());
    const keydown = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
      tabs()[0].dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(keydown('Tab')).toBe(false);
    expect(keydown('Enter')).toBe(false);
    await settle(document);
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
    expect(keydown('ArrowRight')).toBe(true);
  });

  it('follows a new record from the asset page, keeping the selection within its sections', async () => {
    await mount(`<${tabsTag}></${tabsTag}>`, record());
    tabs()[2].click();
    await settle(document);
    const page = document.querySelector<AssetPage>(pageTag)!;
    page.record = { ...record(), content: { ...content, sections: content.sections.slice(0, 2) } };
    await settle(document);
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    expect(panels().map((panel) => panel.hidden)).toEqual([true, false]);
    expect(deepText(panels()[1])).toContain('Suburb Millton');
  });

  it('shows the notice when the model has no page plan', async () => {
    await mount(`<${tabsTag} empty-label="No page for this record"></${tabsTag}>`, record(false));
    expect(tabs()).toHaveLength(0);
    const notice = tabsRoot().querySelector(`${brand.elementPrefix}-notice`)!;
    expect(notice.shadowRoot!.querySelector('[role="status"]')!.textContent).toContain('No page for this record');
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
