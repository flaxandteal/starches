import { describe, expect, it } from 'vitest';
import { bind } from '../src/utils/bind.js';

function render(html: string, data: Record<string, unknown>): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  bind(root, data);
  return root;
}

describe('bind', () => {
  it('data-field fills textContent', () => {
    const root = render('<p data-field="a.b"></p>', { a: { b: 'hello' } });
    expect(root.querySelector('p')?.textContent).toBe('hello');
  });

  it('an <img onerror> value renders as text', () => {
    const value = '<img src=x onerror=alert(1)>';
    const root = render('<p data-field="v"></p>', { v: value });
    expect(root.querySelectorAll('img')).toHaveLength(0);
    expect(root.querySelector('p')?.textContent).toBe(value);
  });

  it('data-attr sets the attribute', () => {
    const root = render('<a data-field="u" data-attr="href">x</a>', { u: 'https://example.org/a' });
    expect(root.querySelector('a')?.getAttribute('href')).toBe('https://example.org/a');
  });

  it('data-attr refuses a javascript: URL', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x']) {
      const root = render('<a data-field="u" data-attr="href">x</a>', { u: bad });
      expect(root.querySelector('a')?.hasAttribute('href')).toBe(false);
    }
    const ok = render('<a data-field="u" data-attr="href">x</a>', { u: '/relative/path' });
    expect(ok.querySelector('a')?.getAttribute('href')).toBe('/relative/path');
  });

  it('data-each repeats per item, and . binds a primitive item', () => {
    const root = render('<ul><li data-each="tags" data-field="."></li></ul>', { tags: ['a', 'b', 'c'] });
    expect([...root.querySelectorAll('li')].map(li => li.textContent)).toEqual(['a', 'b', 'c']);
  });

  it('data-each binds nested fields against the item', () => {
    const root = render('<ul><li data-each="rows"><b data-field="n"></b><i data-each="t" data-field="."></i></li></ul>', {
      n: 'outer',
      rows: [{ n: 'one', t: ['x', 'y'] }, { n: 'two', t: ['z'] }],
    });
    expect([...root.querySelectorAll('b')].map(b => b.textContent)).toEqual(['one', 'two']);
    expect([...root.querySelectorAll('i')].map(i => i.textContent)).toEqual(['x', 'y', 'z']);
  });

  it('data-pass hands the value to the element\'s data property instead of its text', () => {
    const root = render('<x-holder data-each="rows" data-field="." data-pass></x-holder>', { rows: [{ n: 1 }, { n: 2 }] });
    const holders = [...root.querySelectorAll('x-holder')] as (Element & { data?: unknown })[];
    expect(holders.map(el => el.data)).toEqual([{ n: 1 }, { n: 2 }]);
    expect(holders.map(el => el.textContent)).toEqual(['', '']);
  });

  it('data-if removes the element when the value is empty', () => {
    const cases: Record<string, unknown>[] = [{}, { v: '' }, { v: [] }];
    for (const data of cases) {
      const root = render('<p data-if="v">shown</p><span>kept</span>', data);
      expect(root.querySelector('p')).toBeNull();
      expect(root.querySelector('span')?.textContent).toBe('kept');
    }
    expect(render('<p data-if="v">shown</p>', { v: 'x' }).querySelector('p')?.textContent).toBe('shown');
  });

  it('data-markdown sanitises', () => {
    const root = render('<div data-markdown="m"></div>', {
      m: '**bold** <script>window.__x = 1</script><img src=x onerror="window.__x = 1">',
    });
    const div = root.querySelector('div')!;
    expect(div.querySelector('strong')?.textContent).toBe('bold');
    expect(div.querySelectorAll('script')).toHaveLength(0);
    expect(div.innerHTML).not.toContain('onerror');
  });

  it('bind.ts sets innerHTML only for data-markdown', async () => {
    const { default: source } = await import('../src/utils/bind.ts?raw');
    expect(source.match(/\.innerHTML\s*=/g)).toHaveLength(1);
    expect(source).toMatch(/\.innerHTML = markdownToSafeHtml\(/);
  });

  it('safe-html.ts sanitises what it parses', async () => {
    const { default: source } = await import('../src/utils/safe-html.ts?raw');
    expect(source).toMatch(/return DOMPurify\.sanitize\(marked\.parse/);
  });

  it('result-card puts markdown in its template only through markdownHtml', async () => {
    const { default: source } = await import('../src/components/search/result-card/result-card.ts?raw');
    expect(source).toMatch(/markdownHtml\(String\(excerpt/);
    expect(source).not.toMatch(/unsafeHTML/);
  });

  it('map-popup puts markdown in its template only through markdownHtml', async () => {
    const { default: source } = await import('../src/components/search/map-popup/map-popup.ts?raw');
    expect(source).toMatch(/markdownHtml\(String\(excerpt/);
    expect(source).not.toMatch(/unsafeHTML/);
  });

  it('markdown.ts passes only sanitised markdown or HTML to unsafeHTML', async () => {
    const { default: source } = await import('../src/utils/markdown.ts?raw');
    const uses = source.match(/unsafeHTML\([^)]*\)/g) ?? [];
    expect(uses).toEqual(['unsafeHTML(markdownToSafeHtml(source)', 'unsafeHTML(DOMPurify.sanitize(source)']);
  });

  it('field values put markdown and HTML blocks in templates only through markdown.ts', async () => {
    const { default: source } = await import('../src/utils/field-values.ts?raw');
    expect(source).toMatch(/return markdownHtml\(value\.text\)/);
    expect(source).toMatch(/return sanitisedHtml\(block\.html\)/);
    expect(source).not.toMatch(/unsafeHTML|DOMPurify\.sanitize/);
  });
});
