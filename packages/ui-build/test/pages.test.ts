import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { outDir, siteFrom } from './fixtures/site.js';

const slug = brand.slug;

function siteWith(yaml: string): string {
  const siteDir = siteFrom();
  writeFileSync(join(siteDir, 'site.yaml'), yaml);
  return siteDir;
}

const text = (files: string[]) => files.map((file) => readFileSync(file, 'utf8')).join('\n');

describe('page bundles', () => {
  it('writes one bundle per page type, with shared chunks, and the draw add-on ahead of the map page by default', async () => {
    const out = outDir();
    const built = await buildUi({ siteDir: siteFrom(), outDir: out, components: ['map', 'result-card', 'result-list'] });
    for (const page of ['map', 'asset', 'asset-list', 'graph-detail']) {
      expect(existsSync(join(out, `${slug}-${page}.js`))).toBe(true);
    }
    expect(readdirSync(out).filter((file) => file.startsWith(`${slug}-chunk-`)).length).toBeGreaterThan(0);
    expect(built.pages.map.modules.map((file) => basename(file))).toEqual([`${slug}-draw.js`, `${slug}-map.js`]);
    expect(built.pages.map.classic.map((file) => basename(file))).toEqual([`${slug}-csp-actions.js`, `${slug}-pagefind-wasm-fallback.js`]);
    expect(text(built.pages.map.files)).toContain('mapbox-gl-draw');
    // The page code itself, which a bare import loses if the package's `sideEffects` list is applied to it.
    expect(text(built.pages.map.files)).toContain('"polygonFilter"');
    expect(text(built.pages.map.files)).toContain('"result-count"');
    expect(text(built.pages.asset.files)).toContain('"legacy-record"');
    expect(text(built.pages.asset.files)).toContain('"tree-grid"');
    expect(text(built.pages['asset-list'].files)).toContain('"asset-overview"');
    expect(text(built.pages['graph-detail'].files)).toContain('"graph-selector"');
    expect(existsSync(join(out, `${slug}-arcgis.js`))).toBe(false);
    expect(existsSync(join(out, `${slug}-relations.js`))).toBe(false);
  });

  it('a listed PDF export joins the asset page bundle, and an ArcGIS basemap and relations get their add-ons', async () => {
    const yaml = [
      'map:',
      '  basemaps:',
      '    - { id: esri, label: Esri, config: { type: arcgis-vector, url: "https://example.org/style", attribution: Esri } }',
      'relations:',
      '  wasmModule: /ros.wasm',
      '  indexBaseUrl: /relations/',
      '',
    ].join('\n');
    const built = await buildUi({ siteDir: siteWith(yaml), outDir: outDir(), components: ['asset-page', 'pdf-export', 'map'] });
    expect(text(built.pages.asset.files)).toContain('html-to-pdfmake');
    expect(built.pages.asset.modules.map((file) => basename(file))).toEqual([`${slug}-relations.js`, `${slug}-asset.js`]);
    expect(built.pages.map.modules.map((file) => basename(file))).toEqual([`${slug}-draw.js`, `${slug}-arcgis.js`, `${slug}-map.js`]);
    expect(readFileSync(built.pages.map.modules[1], 'utf8')).toContain('@esri/maplibre-arcgis');
    expect(text(built.pages.map.files)).not.toContain('html-to-pdfmake');
  });
});
