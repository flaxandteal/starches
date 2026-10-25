// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { markdownToPdf } from '../src/pdf-document.js';

const nodes = new Map([['site_name', { name: 'Site Name' }]]);
const markdown = [
  '::Description::',
  '[@site_name] Old Mill',
  '[Lot on Plan] 12',
  '::end::',
  '',
  '::History::',
  'Built in 1820.',
  '::end::',
  '',
  '::Description::',
  '[Other] repeated',
  '::end::',
].join('\n');

describe('markdownToPdf', () => {
  it('starts with the title, then each section header and its labelled fields', async () => {
    const { content } = await markdownToPdf(markdown, nodes, 'Old Mill');
    expect(content[0]).toEqual({ text: 'Old Mill', style: 'documentTitle' });

    const headers = content.filter((item: any) => item.table).map((item: any) => item.table.body[0][0].text);
    expect(headers).toEqual(['Description', 'History']);

    const labels = content.filter((item: any) => item.columns).map((item: any) => item.columns[0].text);
    expect(labels).toEqual(['Site Name:', 'Lot on Plan:']);
    expect(content.some((item: any) => item.text === 'Built in 1820.')).toBe(true);
  });
});
