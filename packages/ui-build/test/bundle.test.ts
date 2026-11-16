import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { outDir, siteFrom } from './fixtures/site.js';

const repoRoot = new URL('../../..', import.meta.url).pathname;
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to compare the templates with the Hugo partial');

const slug = brand.slug;
// The selector `definePageComponents` uses to find every page template; `pageTemplate` looks one up by name, so its selector has a quoted value.
const pageComponents = /template\[data-[^"\]]*\]/;

describe('buildUi', () => {
  it('bundles with no overrides and writes an empty templates file', async () => {
    const { file, templates, overrides } = await buildUi({ siteDir: siteFrom(), outDir: outDir() });
    const code = readFileSync(file, 'utf8');
    expect(basename(file)).toMatch(new RegExp(`^${slug}-components-[A-Z0-9]{8}\\.js$`));
    expect(overrides).toEqual([]);
    expect(code).toContain('result-card');
    expect(readFileSync(templates, 'utf8').trim()).toBe('');
  });

  it('a list naming every default and "*" both define result-card and result-list, and page-components is left out', async () => {
    const listed = await buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['result-card', 'result-list', 'result-count', 'notice', 'credit', 'section', 'accordion', 'nodegroup', 'field', 'asset-page', 'record-content', 'record-tabs', 'record-section', 'search-trail', 'result-pager', 'figure', 'image-grid', 'video', 'skip-link', 'site-header', 'breadcrumbs', 'page-header', 'site-footer'] });
    const all = await buildUi({ siteDir: siteFrom(), outDir: outDir(), components: '*' });
    const code = readFileSync(listed.file, 'utf8');
    expect(code).toContain('"result-card"');
    expect(code).toContain('"result-list"');
    expect(readFileSync(all.file, 'utf8')).toBe(code);
    expect(code).not.toMatch(pageComponents);
    console.log(`components bundle: ${code.length} bytes, ${gzipSync(code).length} gzip`);
  });

  it('a site that lists the image gallery gets Swiper left out of the bundle', async () => {
    const { file } = await buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['image-gallery'] });
    const code = readFileSync(file, 'utf8');
    expect(code).toContain('"swiper/bundle"');
    expect(code).toContain('"image-gallery"');
  });

  it('keeps a listed map-features element, which the package sideEffects list would drop', async () => {
    const { file } = await buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['map', 'map-features'] });
    expect(readFileSync(file, 'utf8')).toContain('"map-features"');
  });

  it('a list naming the treegrids bundles both elements, which the default set leaves out', async () => {
    const { file } = await buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['relations-treegrid', 'treegrid'] });
    const code = readFileSync(file, 'utf8');
    expect(code).toContain('"relations-treegrid"');
    expect(code).toMatch(/\w\("treegrid",\w+\)/);
    const defaults = await buildUi({ siteDir: siteFrom(), outDir: outDir() });
    expect(readFileSync(defaults.file, 'utf8')).not.toContain('"relations-treegrid"');
  });

  it("copies MapLibre's stylesheet beside the bundles", async () => {
    const out = outDir();
    const { files } = await buildUi({ siteDir: siteFrom(), outDir: out });
    expect(files['maplibre-gl'].file).toMatch(/^maplibre-gl-[A-Z0-9]{8}\.css$/);
    expect(readFileSync(join(out, files['maplibre-gl'].file), 'utf8')).toContain('.maplibregl-map');
  });

  it('an unknown component name fails and names the available ones', async () => {
    await expect(buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['no-such'] })).rejects.toThrow(
      'Unknown component "no-such"; available: result-card, result-list, result-count, search-input, search-filters, notice, credit, map',
    );
  });

  it('an inherited key such as constructor is not a component', async () => {
    await expect(buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['constructor'] })).rejects.toThrow('Unknown component "constructor"');
  });

  it('a list naming the map bundles its element and not the result components', async () => {
    const { file } = await buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['map'] });
    const code = readFileSync(file, 'utf8');
    expect(code).toMatch(/\w\("map",\w+\)/);
    expect(code).toContain('"mobile-zoom"');
    expect(code).toContain('maplibregl-ctrl');
    expect(code).not.toContain('"result-card"');
  });

  it("bundles the site's map plugins with the map element, each loaded on its own", async () => {
    const siteDir = siteFrom();
    cpSync(new URL('../../map/test/fixtures/plugin-site', import.meta.url).pathname, join(siteDir, brand.projectFolder), { recursive: true });
    const { file } = await buildUi({ siteDir, outDir: outDir(), components: ['map'], plugins: ['map/centre-marker.ts', 'map/throws-on-load.ts'] });
    const code = readFileSync(file, 'utf8');
    expect(code).toMatch(/\w\("map",\w+\)/);
    expect(code).toContain('"centreMarker"');
    expect(code).toContain('map plugin map/throws-on-load.ts failed to load:');
    expect(code).not.toContain(siteDir);
  });

  it('bundles site.ts first, ahead of the components, and the bundle without one is unchanged', async () => {
    const siteDir = siteFrom();
    const plain = readFileSync((await buildUi({ siteDir, outDir: outDir(), components: ['result-card'] })).file, 'utf8');
    expect(plain).not.toContain('SITE-TS-MARKER');
    mkdirSync(join(siteDir, brand.projectFolder), { recursive: true });
    writeFileSync(join(siteDir, brand.projectFolder, 'site.ts'), "console.log('SITE-TS-MARKER');");
    const code = readFileSync((await buildUi({ siteDir, outDir: outDir(), components: ['result-card'] })).file, 'utf8');
    expect(code.indexOf('SITE-TS-MARKER')).toBeGreaterThan(-1);
    expect(code.indexOf('SITE-TS-MARKER')).toBeLessThan(code.indexOf('"result-card"'));
    expect(code).toContain('"error"');
  });

  it('fails the build naming a plugin that is not there', async () => {
    await expect(buildUi({ siteDir: siteFrom(), outDir: outDir(), components: ['map'], plugins: ['map/missing.ts'] })).rejects.toThrow('map/missing.ts');
  });

  it('page-template support is bundled only when the site has a component of its own', async () => {
    const custom = await buildUi({ siteDir: siteFrom('new-component'), outDir: outDir() });
    const override = await buildUi({ siteDir: siteFrom('overrides'), outDir: outDir() });
    const plain = await buildUi({ siteDir: siteFrom(), outDir: outDir() });
    expect(readFileSync(custom.file, 'utf8')).toMatch(pageComponents);
    expect(readFileSync(override.file, 'utf8')).toMatch(pageComponents);
    expect(readFileSync(plain.file, 'utf8')).not.toMatch(pageComponents);
    expect(readFileSync(custom.file, 'utf8')).not.toContain('NEW-COMPONENT-MARKER');
  });

  it('writes each component file as a page template', async () => {
    const { templates } = await buildUi({ siteDir: siteFrom('overrides'), outDir: outDir() });
    expect(templates.endsWith(`${slug}-templates.html`)).toBe(true);
    expect(readFileSync(templates, 'utf8')).toBe(
      `<template data-${slug}="opening-hours"><p data-field="title">NEW-COMPONENT-MARKER</p>\n</template>\n` +
        `<template data-${slug}="result-card"><style>p { color: rgb(1, 2, 3); }\n</style><p data-field="title">OVERRIDE-CARD-MARKER</p>\n</template>\n`,
    );
  });

  it.skipIf(!hasHugo)('writes the same templates as the Hugo partial', async () => {
    const siteDir = siteFrom('overrides');
    const { templates } = await buildUi({ siteDir, outDir: outDir() });
    const partial = `partials/${brand.projectFolder}/component-templates.html`;
    mkdirSync(join(siteDir, 'data'), { recursive: true });
    mkdirSync(join(siteDir, 'layouts/partials', brand.projectFolder), { recursive: true });
    cpSync(join(repoRoot, 'data/brand.json'), join(siteDir, 'data/brand.json'));
    cpSync(join(repoRoot, 'adapters/hugo/layouts', partial), join(siteDir, 'layouts', partial));
    writeFileSync(join(siteDir, 'layouts/index.html'), `[{{ partial "${brand.projectFolder}/component-templates.html" . }}]`);
    writeFileSync(join(siteDir, 'hugo.yaml'), 'baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n');
    execFileSync('hugo', ['--source', siteDir, '--destination', join(siteDir, 'public'), '--quiet']);
    const page = readFileSync(join(siteDir, 'public/index.html'), 'utf8').trim();
    expect(page.length).toBeGreaterThan(2);
    expect(readFileSync(templates, 'utf8')).toBe(`${page.slice(1, -1)}\n`);
  });
});
