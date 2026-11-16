// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { RenderedPage } from '@starches/templates/runtime';
import { contentToPdf } from './pdf-document.js';

const page: RenderedPage = {
  title: [],
  intro: [],
  sections: [
    {
      title: 'Overview',
      blocks: [
        {
          type: 'group',
          title: 'Description',
          rows: [[
            { type: 'field', label: 'Site Name', values: [{ text: 'Old Mill', kind: 'text' }] },
            { type: 'field', label: 'Lot on Plan', values: [{ text: '12/RP1', kind: 'text' }, { text: '13/RP1', kind: 'text' }] },
          ]],
        },
        { type: 'group', title: 'History', rows: [[{ type: 'text', values: [{ text: 'Built in **1820**.', kind: 'markdown' }] }]] },
        { type: 'group', title: 'Empty', rows: [[{ type: 'field', label: 'None', values: [] }]] },
      ],
    },
    { title: 'Location', blocks: [{ type: 'group', title: 'Address', rows: [[{ type: 'field', label: 'Suburb', values: [{ text: 'Millton', kind: 'text' }] }]] }] },
    { title: 'Nothing here', blocks: [] },
  ],
};

describe('contentToPdf', () => {
  it('starts with the title, then each section heading, its group headers and their labelled fields', async () => {
    const { content } = await contentToPdf(page, 'Old Mill');
    expect(content[0]).toEqual({ text: 'Old Mill', style: 'documentTitle' });

    const sections = content.filter((item: any) => item.style === 'pageSection').map((item: any) => item.text);
    expect(sections).toEqual(['Overview', 'Location']);

    const headers = content.filter((item: any) => item.table).map((item: any) => item.table.body[0][0].text);
    expect(headers).toEqual(['Description', 'History', 'Address']);

    const labels = content.filter((item: any) => item.columns).map((item: any) => item.columns[0].text);
    expect(labels).toEqual(['Site Name:', 'Lot on Plan:', 'Suburb:']);
  });

  it('puts a multi-value Lot on Plan in columns and renders markdown text', async () => {
    const { content } = await contentToPdf(page, 'Old Mill');
    const lot = content.find((item: any) => item.columns?.[0].text === 'Lot on Plan:');
    expect(lot.columns[1].table.body[0].map((cell: any) => cell.text)).toEqual(['12/RP1', '13/RP1', '']);
    expect(JSON.stringify(content)).toContain('1820');
  });

  it('ends with the images, maps under Boundary Maps and the rest under Illustrations, each captioned', async () => {
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
    const images = [
      { dataUrl: pixel, alt: 'Site map', name: 'Map 1' },
      { dataUrl: pixel, alt: 'Front', name: 'photo' },
    ];
    const { content } = await contentToPdf(page, 'Old Mill', images);
    const tail = content.slice(-6).map((item: any) => item.text ?? (item.image ? 'image' : undefined));
    expect(tail).toEqual(['Illustrations', 'image', 'Front', 'Boundary Maps', 'image', 'Site map']);
  });
});

