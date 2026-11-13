// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts/runtime';
import { filesManifest } from '@starches/ui-build';
import { writeBuiltFiles } from './built-files';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the page partials');

const work = mkdtempSync(join(tmpdir(), 'page-partials-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

// Each page type, the element its partial places, and the classic scripts ahead of its bundle.
const PAGES: Record<string, { element: string; classic: string[] }> = {
  map: { element: `<${brand.elementPrefix}-map `, classic: ['pagefind-wasm-fallback', 'csp-actions'] },
  asset: { element: `<${brand.elementPrefix}-asset-page>`, classic: ['csp-actions'] },
  'asset-list': { element: '<article id="asset-list">', classic: ['pagefind-wasm-fallback', 'csp-actions'] },
  'graph-detail': { element: '<select id="graph-selector"', classic: [] },
};

const pages: Record<string, string> = {};
let files: ReturnType<typeof writeBuiltFiles>;
let site = '';

beforeAll(() => {
  if (!hasHugo) return;
  site = join(work, 'site');
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(site, path)), { recursive: true });
    writeFileSync(join(site, path), text);
  };
  write('site.yaml', 'title: Test\n');
  files = writeBuiltFiles(site);
  for (const page of Object.keys(PAGES)) {
    write(`layouts/_default/${page}-page.html`, `{{ partial "${brand.slug}/${page}.html" . }}`);
    write(`content/${page}.md`, `---\ntitle: ${page}\nlayout: ${page}-page\nincludeSearch: true\n---\n`);
  }
  const mounts = [
    ['layouts', 'layouts'],
    [join(ROOT, 'adapters/hugo/layouts'), 'layouts'],
    [join(ROOT, 'adapters/hugo/i18n'), 'i18n'],
    [join(ROOT, 'data'), 'data'],
    [join(ROOT, 'adapters/hugo/config/legacy-aliases.json'), 'data/legacyaliases.json'],
    ['site.yaml', 'data/site.yaml'],
    [join(ROOT, 'assets'), 'assets'],
    ['content', 'content'],
  ];
  write('hugo.yaml', [
    'baseURL: /',
    'disableKinds: [taxonomy, term, home, rss, sitemap]',
    // Hugo would otherwise write jsconfig.json into the repo's assets/ folder, which this site mounts.
    'build: { noJSConfigInAssets: true }',
    'module:',
    '  mounts:',
    ...mounts.map(([source, target]) => `    - { source: "${source}", target: "${target}" }`),
  ].join('\n'));
  const out = spawnSync('hugo', ['--source', site, '--destination', join(site, 'public')], { encoding: 'utf8' });
  expect(out.status, out.stdout + out.stderr).toBe(0);
  for (const page of Object.keys(PAGES)) pages[page] = readFileSync(join(site, `public/${page}/index.html`), 'utf8');
}, 120000);

describe.skipIf(!hasHugo)('the page partials', () => {
  describe.each(Object.entries(PAGES))('%s', (page, { element, classic }) => {
    it('places its element and loads one module script, the page bundle, after its classic scripts, each by its hashed name with its integrity', () => {
      const html = pages[page];
      expect(html).toContain(element);
      const tag = (name: string) => `src="/${files[name].file}" integrity="${files[name].integrity}" crossorigin="anonymous"></script>`;
      const modules = [...html.matchAll(/<script type="module" (src="[^"]+"[^>]*><\/script>)/g)].map((m) => m[1]);
      expect(modules).toEqual([tag(page)]);
      const scripts = [...html.matchAll(/<script\b[^>]*\b(src="[^"]+"[^>]*><\/script>)/g)].map((m) => m[1]);
      expect(scripts).toEqual([...classic, page].map(tag));
    });

    it('has the config block and the theme link', () => {
      const html = pages[page];
      expect(html).toMatch(new RegExp(`<script type="application/json" id="${brand.configElementId}">\\{`));
      expect(html).toContain(`<link rel="stylesheet" href="/${files.theme.file}" integrity="sha384-theme" crossorigin="anonymous">`);
    });

    it('has no inline script, no style attribute and nothing from unpkg', () => {
      const html = pages[page];
      const tags = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
      expect(tags.length).toBeGreaterThan(1);
      expect(tags.filter((tag) => !tag.includes(' src=') && !tag.includes('type="application/json"'))).toEqual([]);
      expect(html).not.toMatch(/\sstyle=/);
      expect(html).not.toContain('unpkg');
    });
  });

  it.each(Object.keys(PAGES))('%s links the page look with no theme named, and nothing of GOV.UK', (page) => {
    const [, href, integrity] = pages[page].match(/<link rel="stylesheet" href="(\/css\/asset-theme\.[0-9a-f]{96}\.css)" integrity="([^"]+)" crossorigin="anonymous">/)!;
    const bytes = readFileSync(join(site, 'public', href));
    expect(integrity.replaceAll('&#43;', '+')).toBe(`sha384-${createHash('sha384').update(bytes).digest('base64')}`);
    expect(pages[page]).not.toContain('govuk');
    expect(pages[page]).not.toContain('cleangov');
  });

  it.each(['asset', 'graph-detail'])('%s styles its buttons with the page look', (page) => {
    expect(pages[page]).toContain('class="button button--secondary"');
  });

  it.each(['asset-list', 'graph-detail'])('%s places the breadcrumbs, ending at the page', (page) => {
    const trail = pages[page].match(new RegExp(`<${brand.elementPrefix}-breadcrumbs trail="([^"]+)">`))?.[1] ?? '';
    expect(JSON.parse(trail.replaceAll('&#34;', '"')).at(-1)).toEqual({ label: page });
  });

  // The page header renders the one h1, so the partial itself must have none.
  it.each([
    ['asset-list', 'heading="asset-list"'],
    ['asset', 'id="asset-title" hidden'],
    ['graph-detail', 'id="graph-name" heading="graph-detail"'],
  ])('%s titles the page with the page header and no h1 of its own', (page, attributes) => {
    expect(pages[page]).toContain(`<${brand.elementPrefix}-page-header ${attributes}></${brand.elementPrefix}-page-header>`);
    expect(pages[page]).not.toMatch(/<h1\b/);
  });

  it('asset places the record map in its header, where the theme sizes #map', () => {
    expect(pages.asset).toContain(`<${brand.elementPrefix}-record-map id="map"></${brand.elementPrefix}-record-map>`);
  });

  it.each(['map', 'asset', 'asset-list'])("%s links MapLibre's stylesheet from the site's own files", (page) => {
    expect(pages[page]).toContain(`<link rel="stylesheet" href="/${files['maplibre-gl'].file}" integrity="sha384-maplibre-gl" crossorigin="anonymous">`);
  });

  it('stops the build, saying to run build first, when the manifest is missing', () => {
    rmSync(join(site, 'static'), { recursive: true });
    const out = spawnSync('hugo', ['--source', site, '--destination', join(site, 'public-unbuilt')], { encoding: 'utf8' });
    expect(out.status).not.toBe(0);
    expect(out.stderr).toContain(`static/${brand.slug}-files.json is missing: run the CLI's \`build --out static\` before Hugo`);
  });

  it('builds the asset list without the Pagefind fallback when the site has no search', () => {
    const { map, 'pagefind-wasm-fallback': fallback, ...rest } = files;
    mkdirSync(join(site, 'static'), { recursive: true });
    writeFileSync(join(site, 'static', filesManifest), JSON.stringify(rest));
    rmSync(join(site, 'content/map.md'));
    try {
      const out = spawnSync('hugo', ['--source', site, '--destination', join(site, 'public-record-only')], { encoding: 'utf8' });
      expect(out.status, out.stdout + out.stderr).toBe(0);
      const html = readFileSync(join(site, 'public-record-only/asset-list/index.html'), 'utf8');
      expect(html).toContain(files['asset-list'].file);
      expect(html).toContain(files['csp-actions'].file);
      expect(html).not.toContain(fallback.file);
      expect(map.file).toContain('-map-');
    } finally {
      writeFileSync(join(site, 'content/map.md'), `---\ntitle: map\nlayout: map-page\nincludeSearch: true\n---\n`);
    }
  });

  it('stops the build, naming the file and what was built, when the manifest lacks a page bundle', () => {
    const { map, ...rest } = files;
    mkdirSync(join(site, 'static'), { recursive: true });
    writeFileSync(join(site, 'static', filesManifest), JSON.stringify(rest));
    const out = spawnSync('hugo', ['--source', site, '--destination', join(site, 'public-partial')], { encoding: 'utf8' });
    expect(map.file).toContain('-map-');
    expect(out.status).not.toBe(0);
    expect(out.stderr).toMatch(/the build wrote no "map" \(it wrote asset, asset-list, .*\): run the CLI's `build --out static` again/);
  });
});
