import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { buildPages, placesRecordMap } from '../src/pages.js';
import { outDir, siteFrom } from './fixtures/site.js';

const slug = brand.slug;

function siteWith(yaml: string): string {
  const siteDir = siteFrom();
  writeFileSync(join(siteDir, 'site.yaml'), yaml);
  return siteDir;
}

function withPage(siteDir: string, name: string, frontmatter: string): string {
  const pages = join(siteDir, brand.projectFolder, 'pages');
  mkdirSync(pages, { recursive: true });
  writeFileSync(join(pages, name), `---\nmodel: Place\n${frontmatter}---\n## S\n`);
  return siteDir;
}

const text = (files: string[]) => files.map((file) => readFileSync(file, 'utf8')).join('\n');

// An output and the chunks it imports statically, which evaluate before it.
function staticFiles(file: string): string[] {
  const seen = [file];
  for (const current of seen) {
    for (const [, name] of readFileSync(current, 'utf8').matchAll(/(?:from|import)\s*"\.\/([^"]+)"/g)) {
      const path = join(dirname(file), name);
      if (!seen.includes(path)) seen.push(path);
    }
  }
  return seen;
}

describe('page bundles', () => {
  it('writes one bundle per page type, with shared chunks, and the draw add-on in the map page by default', async () => {
    const out = outDir();
    const built = await buildUi({ siteDir: siteFrom(), outDir: out, components: ['result-card'] });
    for (const page of ['map', 'asset', 'asset-list', 'graph-detail', 'chrome']) {
      expect(basename(built.pages[page].module)).toMatch(new RegExp(`^${slug}-${page}-[A-Z0-9]{8}\\.js$`));
      expect(existsSync(built.pages[page].module)).toBe(true);
    }
    expect(readdirSync(out).filter((file) => file.startsWith(`${slug}-chunk-`)).length).toBeGreaterThan(0);
    expect(built.pages.map.classic.map((file) => basename(file).replace(/-[A-Z0-9]{8}\.js$/, ''))).toEqual([`${slug}-csp-actions`, `${slug}-pagefind-wasm-fallback`]);
    expect(text(built.pages.map.files)).toContain('mapbox-gl-draw');
    // The page code itself, which a bare import loses if the package's `sideEffects` list is applied to it.
    expect(text(built.pages.map.files)).toContain('"polygonFilter"');
    expect(text(built.pages.map.files)).toContain('"result-count"');
    expect(text(built.pages.asset.files)).toContain('"legacy-record"');
    expect(text(built.pages.asset.files)).toContain('"toggle-empty-nodes"');
    expect(text(built.pages['asset-list'].files)).toContain('"asset-overview"');
    expect(text(built.pages['graph-detail'].files)).toContain('"graph-selector"');
    // The components each page template places, whatever the site lists.
    for (const name of ['"map"', '"map-features"', '"map-popup"', '"result-list"']) expect(text(built.pages.map.files)).toContain(name);
    for (const name of ['"asset-page"', '"image-gallery"', '"pdf-export"']) expect(text(built.pages.asset.files)).toContain(name);
    expect(text(built.pages.asset.files)).not.toContain('related-resources-banner');
    // Every page loads the chrome too, so it shares Lit with the page bundle rather than shipping its own.
    for (const name of ['"skip-link"', '"site-header"', '"breadcrumbs"', '"page-header"', '"site-footer"']) expect(text(built.pages.chrome.files)).toContain(name);
    expect(built.pages.chrome.files.filter((file) => built.pages.map.files.includes(file) && basename(file).startsWith(`${slug}-chunk-`)).length).toBeGreaterThan(0);
    expect(text(built.pages.map.files)).not.toContain('maplibre-arcgis');
    expect(readdirSync(out).filter((file) => /-(draw|arcgis|relations)-[A-Z0-9]{8}\.js$/.test(file))).toEqual([]);
  });

  it('bundles a site-provided library from the site\'s own node_modules', async () => {
    const siteDir = siteFrom();
    const draw = join(siteDir, 'node_modules/@mapbox/mapbox-gl-draw');
    mkdirSync(draw, { recursive: true });
    writeFileSync(join(draw, 'package.json'), JSON.stringify({ name: '@mapbox/mapbox-gl-draw', type: 'module', main: 'index.js' }));
    writeFileSync(join(draw, 'index.js'), "export default class MapboxDraw { constructor() { console.log('SITE-DRAW-MARKER'); } }\n");
    const { pages } = await buildUi({ siteDir, outDir: outDir() });
    expect(text(pages.map.files)).toContain('SITE-DRAW-MARKER');
    expect(text(pages.map.files)).not.toContain('"@mapbox/mapbox-gl-draw"');
  });

  it('an ArcGIS basemap and relations get their add-ons and the relations element', async () => {
    const yaml = [
      'map:',
      '  basemaps:',
      '    - { id: esri, label: Esri, config: { type: arcgis-vector, url: "https://example.org/style", attribution: Esri } }',
      'relations:',
      '  wasmModule: /ros.wasm',
      '  indexBaseUrl: /relations/',
      '',
    ].join('\n');
    const built = await buildUi({ siteDir: siteWith(yaml), outDir: outDir() });
    expect(text(built.pages.asset.files)).toContain('related-resources-banner');
    expect(text(built.pages.asset.files)).toContain('relationsMetaSink');
    expect(text(built.pages['graph-detail'].files)).toContain('relationsMetaSink');
    expect(text(built.pages.map.files)).toContain('@esri/maplibre-arcgis');
    expect(text(built.pages.map.files)).toContain('mapbox-gl-draw');
    expect(text(built.pages.map.files)).not.toContain('html-to-pdfmake');
  });

  it("loads the page code with the entry, then site.ts, then the components; the map plugins on the map page, and page-template support where the template places components", async () => {
    const siteDir = siteFrom('new-component');
    cpSync(new URL('../../map/test/fixtures/plugin-site', import.meta.url).pathname, join(siteDir, brand.projectFolder), { recursive: true });
    writeFileSync(join(siteDir, brand.projectFolder, 'site.ts'), "console.log('SITE-TS-MARKER');");
    // Relative, as the CLI passes it.
    const { pages } = await buildUi({ siteDir: relative(process.cwd(), siteDir), outDir: outDir(), plugins: ['map/centre-marker.ts'] });
    // The page code registers DOMContentLoaded listeners, so it must not wait behind the awaited site.ts.
    expect(text(staticFiles(pages.map.module))).toContain('"searchManager"');
    expect(text(staticFiles(pages.asset.module))).toContain('"legacy-record"');
    for (const page of ['map', 'asset', 'asset-list', 'graph-detail']) {
      // The entry awaits site.ts, then imports the components.
      const imports = [...readFileSync(pages[page].module, 'utf8').matchAll(/import\("\.\/([^"]+)"\)/g)].map((m) => m[1]);
      expect(imports, page).toHaveLength(2);
      expect(readFileSync(join(dirname(pages[page].module), imports[0]), 'utf8'), page).toContain('SITE-TS-MARKER');
    }
    expect(text(pages.map.files)).toContain('"centreMarker"');
    expect(text(pages.asset.files)).not.toContain('"centreMarker"');
    expect(text(pages.map.files)).toMatch(/template\[data-[^"\]]*\]/);
    expect(text(pages.asset.files)).toMatch(/template\[data-[^"\]]*\]/);
    expect(text(pages['asset-list'].files)).not.toMatch(/template\[data-[^"\]]*\]/);
  });

  it('the asset page bundles the record map only when a page template turns it on, and finds its search through the add-on', async () => {
    const without = await buildUi({ siteDir: withPage(siteFrom(), 'place.md', 'map: false\n'), outDir: outDir() });
    expect(text(without.pages.asset.files)).not.toContain('record-map');
    expect(text(without.pages.asset.files)).not.toContain('maplibregl');
    expect(text(without.pages.asset.files)).toContain('"searchContext"');
    const placed = await buildUi({ siteDir: withPage(siteFrom(), 'place.md', 'map: true\n'), outDir: outDir() });
    expect(text(placed.pages.asset.files)).toContain('record-map');
    expect(text(placed.pages.asset.files)).toContain('maplibregl');
  });

  it('warns with the template and line when a template turns the record map on without the map package', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const siteDir = withPage(withPage(siteFrom(), 'person.md', ''), 'place.md', 'map: true\n');
    expect(placesRecordMap(siteDir, {}, false)).toBe(false);
    expect(warn.mock.calls).toEqual([[`${join(siteDir, brand.projectFolder, 'pages', 'place.md')}:3: map: true, but ${brand.npmScope}/map is not installed, so the record page shows no map`]]);
    expect(placesRecordMap(siteDir, {}, true)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('a site with only the record package gets the record pages, the asset list without search, and no Pagefind script', async () => {
    const repoPackages = new URL('../..', import.meta.url).pathname;
    // Inside the repo, so the generated entries still resolve the workspace packages.
    const packagesDir = join(mkdtempSync(join(siteFrom(), 'installed-')), 'packages');
    mkdirSync(packagesDir);
    for (const name of ['record', 'core', 'components', 'contracts', 'templates']) symlinkSync(join(repoPackages, name), join(packagesDir, name));
    const shared = { conditions: ['source'], bundle: true, format: 'esm' as const, target: 'es2022', external: ['swiper', 'swiper/*', 'html-to-pdfmake'] };
    const site = { pluginImports: [], configNormaliser: `${brand.npmScope}/contracts` };
    const { pages } = await buildPages(siteFrom(), outDir(), packagesDir, shared, site);
    expect(Object.keys(pages).sort()).toEqual(['asset', 'asset-list', 'chrome', 'graph-detail']);
    expect(text(pages['asset-list'].files)).toContain('"asset-overview"');
    expect(text(pages['asset-list'].files)).not.toContain('"searchManager"');
    expect(pages['asset-list'].classic.map((file) => basename(file))).toEqual([`${slug}-csp-actions.js`]);
    const all = await buildUi({ siteDir: siteFrom(), outDir: outDir() });
    expect(text(all.pages['asset-list'].files)).toContain('"searchManager"');
  });

  it('every page but the chrome reads its config with the normaliser it is given', async () => {
    const configNormaliser = new URL('./fixtures/normaliser.ts', import.meta.url).pathname;
    const { pages } = await buildUi({ siteDir: siteFrom(), outDir: outDir(), configNormaliser });
    for (const page of ['map', 'asset', 'asset-list', 'graph-detail']) {
      expect(text(staticFiles(pages[page].module)), page).toContain('NORMALISER-MARKER');
    }
    expect(text(pages.chrome.files)).not.toContain('NORMALISER-MARKER');
  });
});
