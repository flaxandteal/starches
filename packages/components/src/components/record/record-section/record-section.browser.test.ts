import { brand } from '@starches/contracts';
import type { RenderedSection } from '@starches/templates/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import '../asset-page/asset-page.js';
import type { AssetPage } from '../asset-page/asset-page.js';
import type { AssetRecord } from '../../../context/record.js';
import './record-section.js';
import { deepText, settle } from '../../../../test/dom.js';

const group = (title: string, label: string, text: string) => ({
  type: 'group' as const, title, rows: [[{ type: 'field' as const, label, values: [{ text, kind: 'text' as const }] }]],
});
const overview: RenderedSection = { title: 'Asset Overview', blocks: [group('Names', 'Place Name', 'Old Mill')] };
const location: RenderedSection = { title: 'Asset Location', blocks: [group('Address', 'Suburb', 'Millton')] };

const record = (sections: RenderedSection[]): AssetRecord => ({
  id: 'r', graphId: 'g', title: 'Old Mill', publicView: true, nodes: new Map(), images: [], content: { title: [], intro: [], sections },
});
const pageTag = `${brand.elementPrefix}-asset-page`;
const sectionTag = `${brand.elementPrefix}-record-section`;

async function mount(name: string, rec: AssetRecord): Promise<AssetPage> {
  document.body.innerHTML = `<${pageTag}><${sectionTag} name="${name}"></${sectionTag}></${pageTag}>`;
  const page = document.querySelector<AssetPage>(pageTag)!;
  page.record = rec;
  await settle(document);
  return page;
}

const section = () => document.querySelector(sectionTag)!;

afterEach(() => {
  document.body.replaceChildren();
});

describe('record section', () => {
  it('draws the named section on its own, outside the tabs', async () => {
    await mount('asset-location', record([overview, location]));
    const text = deepText(section());
    expect(text).toContain('Asset Location');
    expect(text).toContain('Suburb Millton');
    expect(text).not.toContain('Old Mill');
  });

  it('draws nothing for a name the plan does not have', async () => {
    await mount('missing', record([overview, location]));
    expect(section().shadowRoot!.childElementCount).toBe(0);
  });

  it('draws its section once a new record from the asset page has it', async () => {
    const page = await mount('asset-location', record([overview]));
    expect(section().shadowRoot!.childElementCount).toBe(0);
    page.record = record([overview, location]);
    await settle(document);
    expect(deepText(section())).toContain('Suburb Millton');
  });
});
