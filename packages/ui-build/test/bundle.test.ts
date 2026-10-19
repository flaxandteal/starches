import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { outDir, siteFrom } from './fixtures/site.js';

describe('buildUi', () => {
  it('bundles with no overrides', async () => {
    const { file, overrides } = await buildUi({ siteDir: siteFrom(), outDir: outDir() });
    const code = readFileSync(file, 'utf8');
    expect(file.endsWith(`${brand.slug}-components.js`)).toBe(true);
    expect(overrides).toEqual([]);
    expect(code).toContain('result-card');
    expect(code).not.toContain('OVERRIDE-CARD-MARKER');
  });

  it('the bundle registers the result-card override', async () => {
    const { file } = await buildUi({ siteDir: siteFrom('overrides'), outDir: outDir() });
    const code = readFileSync(file, 'utf8');
    expect(code).toContain('OVERRIDE-CARD-MARKER');
    expect(code).toContain('rgb(1, 2, 3)');
    // Minifying renames registerOverride, so match the shape of its call: name, then {html, css}.
    expect(code).toMatch(/\("result-card",\{html:`[^`]*OVERRIDE-CARD-MARKER[^`]*`,css:`[^`]*rgb\(1, 2, 3\)/);
    console.log(`fixture bundle gzip: ${gzipSync(code).length} bytes`);
  });

  it('the bundle defines a new component from plain HTML', async () => {
    const { file, overrides } = await buildUi({ siteDir: siteFrom('overrides'), outDir: outDir() });
    const code = readFileSync(file, 'utf8');
    expect(overrides.find((o) => o.name === 'opening-hours')?.isNew).toBe(true);
    expect(code).toContain('NEW-COMPONENT-MARKER');
    expect(code).toMatch(/\("opening-hours"\)/);
  });
});
