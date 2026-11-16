import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { AssetPage } from './asset-page.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const record: AssetRecord = {
  id: 'r1',
  graphId: 'g1',
  title: 'Old Mill',
  publicView: true,
  markdown: '# Old Mill',
  nodes: new Map([['name', { alias: 'name' }]]),
  images: [{ name: 'mill.jpg', alt: 'The mill', caption: 'From the road', previewUrl: '/p.jpg', originalUrl: '/o.jpg', type: 'image/jpeg' }],
  navigation: { position: 2, total: 9, prevHref: '?slug=a', nextHref: '?slug=c', trail: { term: 'mill', filters: { type: ['Mill'] }, area: false, backHref: '/' } },
  content: { title: [], intro: [], sections: [] },
};

class Reader extends LitElement {
  record = new ContextConsumer(this, { context: recordContext, subscribe: true });
  render() {
    return html`<span>${this.record.value?.title ?? 'none'}</span>`;
  }
}
customElements.define(`${brand.elementPrefix}-record-reader`, Reader);

const pageTag = `${brand.elementPrefix}-asset-page`;
const text = (el: Reader) => el.shadowRoot!.querySelector('span')!.textContent;

afterEach(() => {
  document.body.replaceChildren();
});

async function mount(): Promise<{ page: AssetPage; reader: Reader }> {
  document.body.innerHTML = `<${pageTag}><div data-area="main"><${brand.elementPrefix}-record-reader></${brand.elementPrefix}-record-reader></div></${pageTag}>`;
  const page = document.querySelector<AssetPage>(pageTag)!;
  const reader = document.querySelector<Reader>(`${brand.elementPrefix}-record-reader`)!;
  await page.updateComplete;
  await reader.updateComplete;
  return { page, reader };
}

describe('asset page provider', () => {
  it('hands the record to a nested consumer and updates it', async () => {
    const { page, reader } = await mount();
    expect(text(reader)).toBe('none');
    page.record = record;
    await page.updateComplete;
    await reader.updateComplete;
    expect(text(reader)).toBe('Old Mill');
    page.record = { ...record, title: 'New Mill', navigation: undefined };
    await page.updateComplete;
    await reader.updateComplete;
    expect(text(reader)).toBe('New Mill');
    expect(reader.record.value?.images).toHaveLength(1);
  });

  it('keeps a record set before the element is defined', async () => {
    const lateTag = `${brand.elementPrefix}-late-page`;
    const lateReader = `${brand.elementPrefix}-late-reader`;
    document.body.innerHTML = `<${lateTag}><${lateReader}></${lateReader}></${lateTag}>`;
    const early = document.querySelector<AssetPage>(lateTag)!;
    expect(early).not.toBeInstanceOf(AssetPage);
    (early as unknown as { record: AssetRecord }).record = record;
    // A provider must be defined before its consumers, as the bundle's import order does.
    customElements.define(lateTag, class extends AssetPage {});
    customElements.define(lateReader, class extends Reader {});
    const reader = document.querySelector<Reader>(lateReader)!;
    await early.updateComplete;
    await reader.updateComplete;
    expect(text(reader)).toBe('Old Mill');
  });

  it('adds no markup of its own and passes axe', async () => {
    const { page } = await mount();
    expect(getComputedStyle(page).display).toBe('contents');
    expect(page.shadowRoot!.querySelector('slot')).not.toBeNull();
    await expectNoAxeViolations(document.body);
  });
});
