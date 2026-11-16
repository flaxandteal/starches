// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeBuiltFiles } from './built-files';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the map partial');

const work = mkdtempSync(path.join(tmpdir(), 'map-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));

interface SiteExtras {
  params?: string;
  partials?: Record<string, string>;
  strings?: Record<string, string>;
  withHeader?: boolean;
}

// Builds a one-page site from the adapter's layouts whose home page is the map partial; `extraFrontMatter` is added to the page, `extras` to the site.
function build(name: string, extraFrontMatter = '', extras: SiteExtras = {}): string {
  const site = path.join(work, name);
  cpSync(path.join(root, 'adapters/hugo/layouts'), path.join(site, 'layouts'), { recursive: true });
  cpSync(path.join(root, 'adapters/hugo/i18n'), path.join(site, 'i18n'), { recursive: true });
  for (const [file, text] of Object.entries(extras.partials ?? {})) writeFileSync(path.join(site, 'layouts/partials', file), text);
  const stringsFile = path.join(site, 'i18n/en.yaml');
  let strings = readFileSync(stringsFile, 'utf8');
  for (const [key, value] of Object.entries(extras.strings ?? {})) {
    strings = strings.replace(new RegExp(`^${key}:\\n  other: .*$`, 'm'), `${key}:\n  other: ${JSON.stringify(value)}`);
  }
  writeFileSync(stringsFile, strings);
  mkdirSync(path.join(site, 'data'), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  writeBuiltFiles(site);
  const header = extras.withHeader ? `{{ partial "${brand.projectFolder}/site-header.html" . }}` : '';
  writeFileSync(path.join(site, 'layouts/index.html'), `${header}{{ partial "${brand.projectFolder}/map.html" . }}`);
  mkdirSync(path.join(site, 'content'), { recursive: true });
  writeFileSync(path.join(site, 'content/_index.md'), `---\ncenter: "[144, -22.5]"\nzoom: 4.5\nmobileZoom: 3\n${extraFrontMatter}---\n`);
  writeFileSync(
    path.join(site, 'hugo.yaml'),
    `baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n${extras.params ? `params:\n${extras.params}` : ''}module:\n  mounts:\n` +
      ['layouts', 'data', 'i18n', 'content'].map((f) => `  - source: ${f}\n    target: ${f}\n`).join('')
  );
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet', '--environment', 'development']);
  return readFileSync(path.join(out, 'index.html'), 'utf8');
}

let html = '';
let listed = '';
let themed = '';

beforeAll(() => {
  if (!hasHugo) return;
  html = build('plain');
  listed = build('listed', 'map_config:\n  featureList: true\n');
  themed = build('themed', 'includeSearch: true\n', {
    params: `  ${brand.slug}:\n    theme:\n      name: default\n    map:\n      searchPartial: site-search.html\n      bottomSheet: true\n`,
    partials: { 'site-search.html': '<div class="site-search"><input id="search" type="text"><div id="result-count"></div></div>' },
    strings: { [`${brand.slug}_help_content`]: 'Site help', [`${brand.slug}_search_prompt`]: '', [`${brand.slug}_search_result_actions`]: '' },
  });
}, 240000);

describe.skipIf(!hasHugo)('map partial', () => {
  it('places one map element with the front-matter attributes and the toolbar label', () => {
    const tag = `${brand.elementPrefix}-map`;
    const elements = [...html.matchAll(new RegExp(`<${tag}\\s[^>]*>`, 'g'))].map((m) => m[0]);
    expect(elements).toHaveLength(1);
    expect(elements[0]).toContain('center="[144, -22.5]"');
    expect(elements[0]).toContain('zoom="4.5"');
    expect(elements[0]).toContain('mobile-zoom="3"');
    expect(elements[0]).toContain('toolbar-label="Map controls"');
    expect(html).not.toContain('class="map"');
  });

  it('leaves the page without a list or skip link when featureList is unset', () => {
    const tag = `${brand.elementPrefix}-map-features`;
    expect(html).not.toContain(tag);
    expect(html).not.toContain('skip-label');
    expect(html).toContain(`toolbar-label="Map controls"></${brand.elementPrefix}-map>\n\n        </div>\n    </div>\n</div>`);
  });

  it('places the list after the map with its labels', () => {
    const tag = `${brand.elementPrefix}-map-features`;
    const mapAt = listed.indexOf(`</${brand.elementPrefix}-map>`);
    const listAt = listed.indexOf(`<${tag}`);
    expect(mapAt).toBeGreaterThan(0);
    expect(listAt).toBeGreaterThan(mapAt);
    expect([...listed.matchAll(new RegExp(`<${tag}[\\s>]`, 'g'))]).toHaveLength(1);
    expect(listed).toContain('skip-label="Skip the map to the list of places"');
    expect(listed).toContain('label-all="{shown} places in this area"');
  });

  it("renders the site's search partial, help and bottom sheet, and links the named theme", () => {
    expect(themed).toContain('<div class="site-search"><input id="search" type="text"><div id="result-count"></div></div>');
    expect(themed).not.toContain(`<${brand.elementPrefix}-search-input>`);
    expect(themed).toContain('Site help');
    expect(themed).not.toContain('id="instructions"');
    expect(themed).toContain('<div class="offcanvas-body" id="map-offcanvas__content">');
    expect(themed).toContain(`<link rel="stylesheet" href="/${brand.slug}-theme-HASH.css" integrity="sha384-theme" crossorigin="anonymous">`);
  });

  it('keeps its own search box and prompt, with no bottom sheet, and links the theme, when none is configured', () => {
    const page = build('searching', 'includeSearch: true\n');
    expect(page).toContain(`<div id="search"><${brand.elementPrefix}-search-input></${brand.elementPrefix}-search-input></div>`);
    expect(page).toContain(`<div id="result-count" class="result-count"><${brand.elementPrefix}-result-count search></${brand.elementPrefix}-result-count></div>`);
    expect(page).toContain('<div id="instructions">');
    expect(page).toContain('<p>Search above to find assets.</p>');
    expect(page).not.toContain('map-offcanvas');
    expect(page).toContain(`${brand.slug}-theme-HASH.css`);
  }, 120000);

  it('moves the search box and filters into the site header, once, when the page has the header', () => {
    const page = build('header-search', 'title: Ravensfold register\nincludeSearch: true\n', { withHeader: true });
    const header = page.slice(page.indexOf(`<${brand.elementPrefix}-site-header`), page.indexOf(`</${brand.elementPrefix}-site-header>`));
    expect(header).toContain('heading="Ravensfold register"');
    expect(header).toContain('search-position="start"');
    expect(header).not.toContain('search-href=');
    expect(header).toMatch(new RegExp(`<div slot="search">\\s*<div id="search"><${brand.elementPrefix}-search-input></${brand.elementPrefix}-search-input></div>[\\s\\S]*id="filterContent"[\\s\\S]*<${brand.elementPrefix}-search-filters labels=`));
    expect(page.match(/id="search"/g)).toHaveLength(1);
    expect(page.match(/id="filterContent"/g)).toHaveLength(1);
    expect(page.slice(page.indexOf('id="search-column"'))).toContain('<div id="result-count"');
  }, 120000);

  it('gives the filters their display names from the site params', () => {
    const page = build('filter-labels', 'includeSearch: true\n', { params: `  ${brand.slug}:\n    filter_labels:\n      tags: Registers\n` });
    expect(page).toContain(`<${brand.elementPrefix}-search-filters labels="{&#34;tags&#34;:&#34;Registers&#34;}">`);
  }, 120000);

  it("leaves a site's search partial in the results column, with no search in the header", () => {
    const page = build('header-site-search', 'includeSearch: true\n', {
      withHeader: true,
      params: `  ${brand.slug}:\n    map:\n      searchPartial: site-search.html\n`,
      partials: { 'site-search.html': '<div class="site-search"><input id="search" type="text"></div>' },
    });
    expect(page).not.toContain('slot="search"');
    expect(page.match(/id="search"/g)).toHaveLength(1);
    expect(page.slice(page.indexOf('id="search-column"'))).toContain('<div class="site-search">');
  }, 120000);

});
