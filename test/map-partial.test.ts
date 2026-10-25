// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the map partial');

const work = mkdtempSync(path.join(tmpdir(), 'map-partial-'));
const links: string[] = [];
afterAll(() => {
  links.forEach((link) => unlinkSync(link));
  rmSync(work, { recursive: true, force: true });
});

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));
// The page bundles are stubbed: this checks the markup and script order, not the page code.
const gated = ['map', 'search', 'csp-actions', 'pagefind-wasm-fallback'];

interface Built {
  html: string;
  scripts: { src: string; text: string }[];
}

interface Built {
  html: string;
  scripts: { src: string; text: string }[];
}

// The files esbuild bundled, from the inline source map of a development build.
function sourcesOf(script: string): string[] {
  const encoded = script.match(/sourceMappingURL=data:application\/json;base64,(\S+)/)?.[1];
  return encoded ? JSON.parse(Buffer.from(encoded, 'base64').toString()).sources : [];
}

interface SiteExtras {
  params?: string;
  partials?: Record<string, string>;
  strings?: Record<string, string>;
}

// Builds a one-page site from the adapter's layouts whose home page is the map partial; `extraFrontMatter` is added to the page, `extras` to the site.
function build(name: string, extraFrontMatter = '', extras: SiteExtras = {}): Built {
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
  mkdirSync(path.join(site, 'assets'), { recursive: true });
  cpSync(path.join(root, 'packages/map/test/fixtures/plugin-site'), path.join(site, brand.projectFolder), { recursive: true });
  for (const stub of gated) writeFileSync(path.join(site, `assets/${stub}.ts`), `console.log("${stub.toUpperCase()}-STUB");\n`);
  writeFileSync(path.join(site, 'layouts/index.html'), `{{ partial "${brand.projectFolder}/map.html" . }}`);
  mkdirSync(path.join(site, 'content'), { recursive: true });
  writeFileSync(path.join(site, 'content/_index.md'), `---\ncenter: "[144, -22.5]"\nzoom: 4.5\nmobileZoom: 3\n${extraFrontMatter}---\n`);
  // The components bundle imports maplibre and lit from node_modules, which Hugo looks for beside the site.
  symlinkSync(path.join(root, 'node_modules'), path.join(site, 'node_modules'));
  links.push(path.join(site, 'node_modules'));
  const mount = (folder: string) =>
    `  - source: ${path.join(root, 'packages', folder, 'src')}\n    target: assets/${brand.npmScope}/${folder}\n`;
  writeFileSync(
    path.join(site, 'hugo.yaml'),
    `baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n${extras.params ? `params:\n${extras.params}` : ''}module:\n  mounts:\n` +
      ['layouts', 'data', 'assets', 'i18n', 'content'].map((f) => `  - source: ${f}\n    target: ${f}\n`).join('') +
      ['map', 'components', 'contracts', 'core'].map(mount).join('') +
      `  - source: ${brand.projectFolder}\n    target: assets/${brand.projectFolder}\n`
  );
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet', '--environment', 'development']);
  const html = readFileSync(path.join(out, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => ({ src: m[1], text: readFileSync(path.join(out, m[1]), 'utf8') }));
  return { html, scripts };
}

let plain: Built;
let listed: Built;
let plugged: Built;
let themed: Built;
let html = '';
let scripts: Built['scripts'] = [];

beforeAll(() => {
  if (!hasHugo) return;
  plain = build('plain');
  ({ html, scripts } = plain);
  listed = build('listed', 'map_config:\n  featureList: true\n');
  plugged = build('plugged', `${brand.slug}:\n  map:\n    plugins: [map/centre-marker.ts, map/throws-on-load.ts]\n`);
  themed = build('themed', 'includeSearch: true\n', {
    params: `  ${brand.slug}:\n    theme:\n      name: qld\n    map:\n      searchPartial: site-search.html\n      bottomSheet: true\n`,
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

  it('loads the gated bundles before one components bundle that defines the map element', () => {
    const components = scripts.filter(({ text }) => /define\d*\("map"/.test(text));
    expect(components).toHaveLength(1);
    const componentsAt = scripts.indexOf(components[0]);
    for (const name of ['map', 'search']) {
      const at = scripts.findIndex(({ text }) => text.includes(`${name.toUpperCase()}-STUB`));
      expect(at, name).toBeGreaterThanOrEqual(0);
      expect(at, name).toBeLessThan(componentsAt);
    }
    const litCopies = scripts.flatMap(({ text }) => sourcesOf(text)).filter((s) => s.endsWith('node_modules/lit-html/src/lit-html.ts'));
    expect(litCopies).toHaveLength(1);
  });

  it('leaves the page without a list or skip link when featureList is unset', () => {
    const tag = `${brand.elementPrefix}-map-features`;
    expect(html).not.toContain(tag);
    expect(html).not.toContain('skip-label');
    expect(html).toContain(`toolbar-label="Map controls"></${brand.elementPrefix}-map>\n\n        </div>\n    </div>\n</div>`);
    expect(scripts.some(({ text }) => new RegExp(`define\\d*\\("map-features"`).test(text))).toBe(false);
  });

  it('places the list after the map with its labels and one components bundle that defines it', () => {
    const tag = `${brand.elementPrefix}-map-features`;
    const mapAt = listed.html.indexOf(`</${brand.elementPrefix}-map>`);
    const listAt = listed.html.indexOf(`<${tag}`);
    expect(mapAt).toBeGreaterThan(0);
    expect(listAt).toBeGreaterThan(mapAt);
    expect([...listed.html.matchAll(new RegExp(`<${tag}[\\s>]`, 'g'))]).toHaveLength(1);
    expect(listed.html).toContain('skip-label="Skip the map to the list of places"');
    expect(listed.html).toContain('label-all="{shown} places in this area"');
    const bundles = listed.scripts.filter(({ text }) => /define\d*\("map-features"/.test(text));
    expect(bundles).toHaveLength(1);
    expect(/define\d*\("map"/.test(bundles[0].text)).toBe(true);
  });

  it("bundles the page's map plugins with the map element and the one copy of MapLibre", () => {
    const bundles = plugged.scripts.filter(({ text }) => /define\d*\("map"/.test(text));
    expect(bundles).toHaveLength(1);
    const sources = sourcesOf(bundles[0].text);
    expect(sources.filter((s) => s.endsWith('map/centre-marker.ts'))).toHaveLength(1);
    expect(sources.filter((s) => s.endsWith('map/throws-on-load.ts'))).toHaveLength(1);
    expect(sources.filter((s) => s.endsWith('node_modules/maplibre-gl/src/ui/map.ts'))).toHaveLength(1);
    expect(bundles[0].text).toContain('map plugin map/throws-on-load.ts failed to load:');
    expect(scripts.flatMap(({ text }) => sourcesOf(text)).filter((s) => s.endsWith('map/centre-marker.ts'))).toEqual([]);
  });

  it("renders the site's search partial, help and bottom sheet, and links the named theme", () => {
    expect(themed.html).toContain('<div class="site-search"><input id="search" type="text"><div id="result-count"></div></div>');
    expect(themed.html).not.toContain('<div id="search"></div>');
    expect(themed.html).toContain('Site help');
    expect(themed.html).not.toContain('id="instructions"');
    expect(themed.html).toContain('<div class="offcanvas-body" id="map-offcanvas__content">');
    expect(themed.html).toContain(`<link rel="stylesheet" href="/${brand.slug}-theme.css">`);
  });

  it('keeps its own search box and prompt, with no bottom sheet or theme link, when none is configured', () => {
    const page = build('searching', 'includeSearch: true\n').html;
    expect(page).toContain('<div id="search"></div>');
    expect(page).toContain('<div id="instructions">');
    expect(page).toContain('<p>Search above to find assets.</p>');
    expect(page).not.toContain('map-offcanvas');
    expect(page).not.toContain('-theme.css');
  }, 120000);

  it('fails the build naming a map plugin that is not there', () => {
    expect(() => build('missing', `${brand.slug}:\n  map:\n    plugins: [map/missing.ts]\n`)).toThrow();
    // The build helper runs Hugo quietly, which hides the error text.
    const { stderr } = spawnSync('hugo', ['--source', path.join(work, 'missing')], { encoding: 'utf8' });
    expect(stderr).toContain(`map.plugins: map/missing.ts is not in ${brand.projectFolder}`);
  }, 60000);
});
