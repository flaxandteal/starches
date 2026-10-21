import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { build } from '../src/build.js';

const STUB = `import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
if (process.env.STUB_LOG) appendFileSync(process.env.STUB_LOG, args.join(' ') + '\\n');
if (process.env.STUB_FAIL === args[0]) process.exit(3);
if (args[0] === 'init') {
  const prebuild = join(args[2], 'prebuild');
  mkdirSync(join(prebuild, 'indexTemplates'), { recursive: true });
  writeFileSync(join(prebuild, 'prebuild.json'), '{"sources":[]}');
  writeFileSync(join(prebuild, 'graphs.json'), '{}');
}
`;

// Stands in for the builder bin, which loads a native module; it records its arguments and init writes a sample prebuild/.
const tempDir = () => mkdtempSync(join(tmpdir(), 'cli-test-'));
const binEnv = `${brand.slug.toUpperCase()}_BUILDER_BIN`;
function useStub(): void {
  const file = join(tempDir(), 'stub-bin.mjs');
  writeFileSync(file, STUB);
  process.env[binEnv] = file;
}

/** A temp site seeded with the fixture prebuild/. */
function fixtureSite(): string {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  const site = tempDir();
  cpSync(join(fixtures, 'data', 'prebuild'), join(site, 'prebuild'), { recursive: true });
  return site;
}

let log: string;
beforeEach(() => {
  useStub();
  log = join(tempDir(), 'calls.log');
  process.env.STUB_LOG = log;
});
afterEach(() => {
  delete process.env[binEnv];
  delete process.env.STUB_LOG;
  delete process.env.STUB_FAIL;
});

describe('build', () => {
  it('runs etl per source, then index, then the UI bundle, in order', async () => {
    const site = fixtureSite();
    const out = join(tempDir(), 'out');
    mkdirSync(out);
    await build({ siteDir: site, out });
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['etl', 'etl', 'etl', 'index']);
    expect(calls[0]).toContain('place-public.json');
    expect(calls[0]).toContain(`--prefix PL_ --site ${out}`);
    expect(calls[3]).toContain(`--site ${out}`);
    expect(existsSync(join(out, `${brand.slug}-components.js`))).toBe(true);
    expect(existsSync(join(out, `${brand.slug}-templates.html`))).toBe(true);
  });

  it('stops and names the failing step', async () => {
    const site = fixtureSite();
    process.env.STUB_FAIL = 'index';
    const out = join(tempDir(), 'out');
    await expect(build({ siteDir: site, out })).rejects.toThrow(/^index failed/);
    expect(existsSync(join(out, `${brand.slug}-components.js`))).toBe(false);
  });

  it('refuses a site with no prebuild.json', async () => {
    const site = tempDir();
    writeFileSync(join(site, 'x'), '');
    await expect(build({ siteDir: site, out: site })).rejects.toThrow(/init/);
  });
});
