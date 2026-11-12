import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { brand } from '@starches/contracts';
import { describe, expect, it, vi } from 'vitest';
import { pickAdapter } from '../src/adapter.js';
import { build } from '../src/build.js';

const BUILDER = resolve(__dirname, '../../builder');
const ready = existsSync(join(BUILDER, 'dist/index.js')) && readdirSync(BUILDER).some((f) => f.endsWith('.node'));
// The site job sets this; the verify job has no native module, so there the test skips.
if (!ready && process.env.SITE_E2E_REQUIRED) throw new Error('the real-builder build test cannot run: the builder or its native module is not built');

const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
const cases: Record<string, { resourceinstanceid: string }[]> = JSON.parse(readFileSync(join(fixtures, 'data/cases.json'), 'utf8'));

/** A site seeded with the fixture prebuild/, inside the repo so its packages resolve. */
function fixtureSite(): string {
  const sites = new URL('../../../node_modules/.cache/', import.meta.url).pathname;
  mkdirSync(sites, { recursive: true });
  const site = mkdtempSync(join(sites, 'cli-site-'));
  cpSync(join(fixtures, 'data/prebuild'), join(site, 'prebuild'), { recursive: true });
  return site;
}

/** The text of every JSON file under `dirs`; Pagefind's own files are gzipped and rewritten whole each build. */
function texts(...dirs: string[]): string[] {
  return dirs.filter((dir) => existsSync(dir)).flatMap((dir) =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && (entry.name.endsWith('.json') || entry.name.endsWith('.pi')))
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')),
  );
}

describe.skipIf(!ready)('build with the real builder', { timeout: 300000 }, () => {
  it('publishes only what this run produced: nothing private after a public build, nothing of a deleted record', async () => {
    const site = fixtureSite();
    const out = join(mkdtempSync(join(tmpdir(), 'cli-test-')), 'out');
    const outputs = () => texts(out, join(site, 'prebuild/preindex'), join(site, 'prebuild/fgb'));
    const mentioning = (needle: string) => outputs().filter((text) => text.includes(needle)).length;
    const records = () => readdirSync(join(out, 'definitions/business_data'));
    // The fixture records name no registry, so an earlier run's map points for one are written by hand.
    const stalePoints = join(site, 'prebuild/fgb/Private Register---place-private.json');
    const mapRegistries = () => Object.keys(JSON.parse(readFileSync(join(out, 'fgb/index.json'), 'utf8')));
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => {});
    const run = (includePrivate: boolean) => build({ siteDir: site, out, includePrivate, adapter: pickAdapter(site) });
    try {
      await run(true);
      const privateIds = cases.private.map((c) => c.resourceinstanceid);
      const privateSlugs = records().filter((file) => file.startsWith('PX_') || file.startsWith('PV_')).map((file) => file.replace(/\.json$/, ''));
      expect(privateSlugs).toHaveLength(5);
      for (const needle of [...privateIds, ...privateSlugs]) expect(mentioning(needle), needle).toBeGreaterThan(0);

      await run(false);
      expect(records().length).toBeGreaterThan(40);
      for (const needle of [...privateIds, ...privateSlugs]) expect(mentioning(needle), needle).toBe(0);
      writeFileSync(stalePoints, '[[-6.84,54.47]]');
      await run(false);
      expect(existsSync(stalePoints)).toBe(false);
      expect(mapRegistries()).not.toContain('Private Register');
      expect(existsSync(join(out, 'fgb/Private Register.fgb'))).toBe(false);

      const [deleted] = cases['multi-name-with-primary'];
      const [kept] = cases['multi-address'];
      const sourceFile = join(site, 'prebuild/business_data/place-public.json');
      const source = JSON.parse(readFileSync(sourceFile, 'utf8'));
      source.business_data.resources = source.business_data.resources.filter((r: any) => r.resourceinstance.resourceinstanceid !== deleted.resourceinstanceid);
      writeFileSync(sourceFile, JSON.stringify(source));
      const deletedSlug = records().find((file) => file.endsWith(`-${deleted.resourceinstanceid.slice(0, 6)}.json`))!.replace(/\.json$/, '');
      expect(mentioning(deletedSlug)).toBeGreaterThan(0);

      await run(false);
      expect(mentioning(deletedSlug)).toBe(0);
      expect(mentioning(deleted.resourceinstanceid)).toBe(0);
      expect(mentioning(kept.resourceinstanceid)).toBeGreaterThan(0);
    } finally {
      quiet.mockRestore();
    }
  });
});
