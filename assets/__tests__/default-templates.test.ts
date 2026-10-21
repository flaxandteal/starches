// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Handlebars from 'handlebars';
import { describe, expect, it } from 'vitest';

const names = [
  'result-card-template',
  'filter-list-template',
  'map-dialog-template',
  'asset-nodegroup-template',
];

const source = (name: string) =>
  readFileSync(resolve(__dirname, `../../static/templates/${name}.html`), 'utf8');
const render = (name: string, data: object) => Handlebars.compile(source(name))(data);

describe('default handlebars templates', () => {
  it.each(names)('%s has no inline handlers, scripts or styles', (name) => {
    const html = source(name);
    expect(html).not.toMatch(/\son\w+\s*=/i);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
  });

  it('result card renders one card with the hooks pagefind.ts reads', () => {
    const html = render('result-card-template', {
      title: 'Old Mill', excerpt: '<p>A mill</p>', url: '/asset/mill', location: [153.02, -27.47],
      thumbnailURL: '/t.jpg', thumbnailAlt: 'mill', slug: 'mill',
    });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelectorAll('[data-slug="mill"]')).toHaveLength(1);
    const view = doc.querySelector('a.view-button');
    expect(view?.getAttribute('data-location')).toBe('153.02,-27.47');
    expect(doc.querySelector('a.open-button')?.getAttribute('href')).toBe('/asset/mill');
    expect(doc.querySelector('img')?.getAttribute('alt')).toBe('mill');
    expect(html).toContain('A mill');
  });

  it('result card omits view-on-map and image without data', () => {
    const doc = new DOMParser().parseFromString(
      render('result-card-template', { title: 'T', url: '/u', slug: 's' }), 'text/html');
    expect(doc.querySelector('a.open-button')).not.toBeNull();
    expect(doc.querySelector('a.view-button')).toBeNull();
    expect(doc.querySelector('img')).toBeNull();
  });

  it('filter list has wrapper and pill-container hooks with value and count placeholders', () => {
    const doc = new DOMParser().parseFromString(source('filter-list-template'), 'text/html');
    const pill = doc.querySelector('[data-pagefind-filters="wrapper"] [data-pagefind-filters="pill-container"]');
    expect(pill).not.toBeNull();
    expect(pill?.innerHTML).toContain('{{value}}');
    expect(pill?.innerHTML).toContain('{{count}}');
    expect(pill?.querySelector('input')).not.toBeNull();
  });

  it('map dialog shows title, excerpt and link', () => {
    const html = render('map-dialog-template', {
      title: 'Old Mill', excerpt: '<p>A mill</p>', location: [1, 2], url: '/asset/mill',
    });
    expect(html).toContain('Old Mill');
    expect(html).toContain('A mill');
    expect(html).toContain('href="/asset/mill"');
  });

  it('nodegroup renders fields, id and open state', () => {
    const data = { title: 'Names', id: 'names-default', sectionId: 'default', fields: [{ label: 'Alias', value: '<b>Mill</b>' }] };
    const open = new DOMParser().parseFromString(
      render('asset-nodegroup-template', { ...data, initiallyExpanded: true }), 'text/html');
    const details = open.querySelector('details#names-default');
    expect(details?.hasAttribute('open')).toBe(true);
    expect(details?.getAttribute('data-section')).toBe('default');
    expect(open.querySelector('dt')?.textContent).toBe('Alias');
    expect(open.querySelector('dd b')?.textContent).toBe('Mill');
    const closed = new DOMParser().parseFromString(
      render('asset-nodegroup-template', { ...data, initiallyExpanded: false }), 'text/html');
    expect(closed.querySelector('details')?.hasAttribute('open')).toBe(false);
  });

  it('nodegroup falls back to body when there are no fields', () => {
    const html = render('asset-nodegroup-template', { title: 'T', id: 'i', body: '<p>raw body</p>' });
    expect(html).toContain('raw body');
  });
});
