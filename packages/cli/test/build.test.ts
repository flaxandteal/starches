import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { brand } from '@starches/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickAdapter } from '../src/adapter.js';
import { build } from '../src/build.js';
import { filesManifest } from '@starches/ui-build';

const STUB = `import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
if (process.env.STUB_LOG) appendFileSync(process.env.STUB_LOG, args.join(' ') + ' cwd=' + process.cwd() + '\\n');
if (process.env.STUB_FAIL === args[0]) process.exit(3);
if (args[0] === 'init') {
  const prebuild = join(args[2], 'prebuild');
  mkdirSync(prebuild, { recursive: true });
  writeFileSync(join(prebuild, '.gitignore'), 'preindex\\n');
  writeFileSync(join(args[2], 'site.yaml'), 'sources: []\\n');
}
`;

// Stands in for the builder bin, which loads a native module; it records its arguments and init writes a sample site.yaml and prebuild/.
const tempDir = () => mkdtempSync(join(tmpdir(), 'cli-test-'));
const binEnv = `${brand.slug.toUpperCase()}_BUILDER_BIN`;
function useStub(): void {
  const file = join(tempDir(), 'stub-bin.mjs');
  writeFileSync(file, STUB);
  process.env[binEnv] = file;
}

// Inside the repo, so a site's own code resolves the workspace packages as it would from its install.
const sites = new URL('../../../node_modules/.cache/', import.meta.url).pathname;

/** A temp site seeded with the fixture prebuild/. */
function fixtureSite(): string {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  mkdirSync(sites, { recursive: true });
  const site = mkdtempSync(join(sites, 'cli-site-'));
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

// A file the build wrote, by its name in the manifest.
const built = (out: string, name: string) => join(out, JSON.parse(readFileSync(join(out, filesManifest), 'utf8'))[name].file);

describe('build', () => {
  it('runs etl per source, then index, then the UI bundle, in order', async () => {
    const site = fixtureSite();
    const out = join(tempDir(), 'out');
    mkdirSync(out);
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['etl', 'etl', 'etl', 'etl', 'index']);
    expect(calls[0]).toContain('place-public.json');
    expect(calls[0]).toContain(`--prefix PL_ --site ${out}`);
    expect(calls[4]).toContain(`--site ${out}`);
    expect(existsSync(built(out, 'components'))).toBe(true);
    expect(existsSync(join(out, `${brand.slug}-templates.html`))).toBe(true);
    expect(existsSync(join(out, 'js', 'precompiled-templates.js'))).toBe(false);
    expect(readFileSync(built(out, 'theme'), 'utf8')).toContain(`${brand.cssPrefix}-color-text-default:`);
  });

  it('runs the builder in the site folder, from another folder or from inside another site', async () => {
    const site = fixtureSite();
    const cwd = process.cwd();
    for (const from of [tempDir(), fixtureSite()]) {
      writeFileSync(log, '');
      process.chdir(from);
      try {
        await build({ siteDir: relative(from, site), out: join(tempDir(), 'out'), adapter: pickAdapter(site) });
      } finally {
        process.chdir(cwd);
      }
      const calls = readFileSync(log, 'utf8').trim().split('\n');
      expect(calls).toHaveLength(5);
      for (const call of calls) expect(call.split(' cwd=')[1]).toBe(site);
      expect(calls[0]).toContain(`--file ${join(site, 'prebuild/business_data/place-public.json')} `);
    }
  });

  it('writes and clears --out inside the site, not the folder it is called from', async () => {
    const site = fixtureSite();
    const from = tempDir();
    const unrelated = join(from, 'static', 'fgb', 'keep.fgb');
    mkdirSync(dirname(unrelated), { recursive: true });
    writeFileSync(unrelated, '');
    const cwd = process.cwd();
    process.chdir(from);
    try {
      await build({ siteDir: relative(from, site), out: 'static', adapter: pickAdapter(site) });
    } finally {
      process.chdir(cwd);
    }
    expect(existsSync(unrelated)).toBe(true);
    expect(existsSync(built(join(site, 'static'), 'components'))).toBe(true);
    expect(readFileSync(log, 'utf8')).toContain(`--site ${join(site, 'static')} `);
  });

  it('writes and prints one bundle per page type', async () => {
    const site = fixtureSite();
    const out = join(tempDir(), 'out');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await build({ siteDir: site, out, adapter: pickAdapter(site) });
      const printed = log.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith('page bundle: '));
      const pages = ['map', 'asset', 'asset-list', 'graph-detail', 'chrome'].map((page) => built(out, page));
      expect(printed).toEqual(pages.map((file) => `page bundle: ${file}`));
      for (const file of pages) expect(existsSync(file)).toBe(true);
    } finally {
      log.mockRestore();
    }
  });

  it('builds from site.yaml alone, taking its sources, tokens and components', async () => {
    const site = tempDir();
    const yaml = 'sources:\n  - { resources: prebuild/business_data/a.json, slugPrefix: A_ }\n';
    writeFileSync(join(site, 'site.yaml'), `${yaml}theme:\n  tokens:\n    color:\n      text:\n        link: { $type: color, $value: '#aa0000' }\n`);
    const out = join(tempDir(), 'out');
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['etl', 'index']);
    expect(calls[0]).toContain(`prebuild/business_data/a.json --prefix A_ --site ${out}`);
    writeFileSync(join(site, 'site.yaml'), yaml);
    const plain = join(tempDir(), 'out');
    await build({ siteDir: site, out: plain, adapter: pickAdapter(site) });
    const css = (dir: string) => readFileSync(built(dir, 'theme'), 'utf8');
    expect(css(out)).not.toBe(css(plain));
    writeFileSync(join(site, 'site.yaml'), `${yaml}components: [no-such-component]\n`);
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/ui bundle failed.*no-such-component/);
  });

  it('builds the theme site.json names, and fails on an unknown one', async () => {
    const site = fixtureSite();
    mkdirSync(join(site, brand.projectFolder));
    const siteJson = join(site, brand.projectFolder, 'site.json');
    const out = join(tempDir(), 'out');
    writeFileSync(siteJson, '{"theme":{"name":"default","tokens":{"color":{"text":{"link":{"$type":"color","$value":"#aa0000"}}}}}}');
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    const plain = join(tempDir(), 'out');
    writeFileSync(siteJson, '{}');
    await build({ siteDir: site, out: plain, adapter: pickAdapter(site) });
    const css = (dir: string) => readFileSync(built(dir, 'theme'), 'utf8');
    expect(css(out)).not.toBe(css(plain));
    writeFileSync(siteJson, '{"theme":{"name":"defualt"}}');
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/ui bundle failed.*did you mean "default"/);
  });

  it('bundles only the components site.json lists, and rejects a bad site.json', async () => {
    const site = fixtureSite();
    mkdirSync(join(site, brand.projectFolder));
    const siteJson = join(site, brand.projectFolder, 'site.json');
    writeFileSync(siteJson, '{"components":["no-such-component"]}');
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/ui bundle failed.*no-such-component/);
    writeFileSync(siteJson, '{"components":"result-card"}');
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/site\.json.*components/);
  });

  it("bundles the map plugins site.json lists from the site's project folder", async () => {
    const site = fixtureSite();
    cpSync(new URL('../../map/test/fixtures/plugin-site', import.meta.url).pathname, join(site, brand.projectFolder), { recursive: true });
    writeFileSync(join(site, brand.projectFolder, 'site.json'), '{"components":["map"],"map":{"plugins":["map/centre-marker.ts"]}}');
    const out = join(tempDir(), 'out');
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    expect(readFileSync(built(out, 'components'), 'utf8')).toContain('"centreMarker"');
  });

  it('reads the Hugo map plugins from the params Hugo resolves', async () => {
    const site = fixtureSite();
    const bin = tempDir();
    writeFileSync(join(bin, 'hugo'), `#!/bin/sh\necho '{"params":{"${brand.slug}":{"map":{"plugins":["map/no-such-plugin.ts"]}}}}'\n`, { mode: 0o755 });
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site, 'hugo') })).rejects.toThrow(/ui bundle failed: map\.plugins: map\/no-such-plugin\.ts/);
    } finally {
      process.env.PATH = path;
    }
  });

  it('reads the Hugo adapter list from the params Hugo resolves', async () => {
    const site = fixtureSite();
    const bin = tempDir();
    writeFileSync(join(bin, 'hugo'), `#!/bin/sh\necho '{"params":{"${brand.slug}":{"components":["no-such-component"]}}}'\n`, { mode: 0o755 });
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site, 'hugo') })).rejects.toThrow(/no-such-component/);
    } finally {
      process.env.PATH = path;
    }
  });

  it('takes the Hugo components from site.yaml over the params Hugo resolves', async () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'site.yaml'), 'components: [result-card]\n');
    const bin = tempDir();
    writeFileSync(join(bin, 'hugo'), `#!/bin/sh\necho '{"params":{"${brand.slug}":{"components":["no-such-component"]}}}'\n`, { mode: 0o755 });
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      const out = join(tempDir(), 'out');
      await build({ siteDir: site, out, adapter: pickAdapter(site, 'hugo') });
      expect(readFileSync(built(out, 'components'), 'utf8')).toContain('result-card');
    } finally {
      process.env.PATH = path;
    }
  });

  it('stops and names the failing step', async () => {
    const site = fixtureSite();
    process.env.STUB_FAIL = 'index';
    const out = join(tempDir(), 'out');
    await expect(build({ siteDir: site, out, adapter: pickAdapter(site) })).rejects.toThrow(/^index failed/);
    expect(existsSync(join(out, filesManifest))).toBe(false);
  });

  it('refuses a site with no site.yaml or legacy config', async () => {
    const site = tempDir();
    writeFileSync(join(site, 'x'), '');
    await expect(build({ siteDir: site, out: site, adapter: pickAdapter(site) })).rejects.toThrow(/init/);
  });
});
