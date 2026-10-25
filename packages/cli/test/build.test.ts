import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pickAdapter } from '../src/adapter.js';
import { build } from '../src/build.js';

const STUB = `import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
if (process.env.STUB_LOG) appendFileSync(process.env.STUB_LOG, args.join(' ') + '\\n');
if (process.env.STUB_FAIL === args[0]) process.exit(3);
if (args[0] === 'init') {
  const prebuild = join(args[2], 'prebuild');
  mkdirSync(prebuild, { recursive: true });
  writeFileSync(join(prebuild, 'prebuild.json'), '{"sources":[]}');
  writeFileSync(join(prebuild, 'graphs.json'), '{}');
}
`;

const TEMPLATE_NAMES = ['result-card-template.html', 'filter-list-template.html', 'asset-nodegroup-template.html', 'map-dialog-template.html'];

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

/** Installs a fake root package holding every default template into `site`, and returns its templates folder. */
function installPackageTemplates(site: string): string {
  const root = join(site, 'node_modules', brand.slug);
  const templates = join(root, 'static', 'templates');
  mkdirSync(templates, { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"x"}');
  for (const name of TEMPLATE_NAMES) writeFileSync(join(templates, name), 'package');
  return templates;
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
    installPackageTemplates(site);
    const out = join(tempDir(), 'out');
    mkdirSync(out);
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['etl', 'etl', 'etl', 'index', 'precompileTemplates']);
    expect(calls[0]).toContain('place-public.json');
    expect(calls[0]).toContain(`--prefix PL_ --site ${out}`);
    expect(calls[3]).toContain(`--site ${out}`);
    expect(existsSync(join(out, `${brand.slug}-components.js`))).toBe(true);
    expect(existsSync(join(out, `${brand.slug}-templates.html`))).toBe(true);
    expect(readFileSync(join(out, `${brand.slug}-theme.css`), 'utf8')).toContain(`${brand.cssPrefix}-color-text-default:`);
  });

  it('builds the theme site.json names, and fails on an unknown one', async () => {
    const site = fixtureSite();
    installPackageTemplates(site);
    mkdirSync(join(site, brand.projectFolder));
    const siteJson = join(site, brand.projectFolder, 'site.json');
    const out = join(tempDir(), 'out');
    writeFileSync(siteJson, '{"theme":{"name":"public-sector"}}');
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    const plain = join(tempDir(), 'out');
    writeFileSync(siteJson, '{}');
    await build({ siteDir: site, out: plain, adapter: pickAdapter(site) });
    const css = (dir: string) => readFileSync(join(dir, `${brand.slug}-theme.css`), 'utf8');
    expect(css(out)).not.toBe(css(plain));
    writeFileSync(siteJson, '{"theme":{"name":"public-sectr"}}');
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/ui bundle failed.*did you mean "public-sector"/);
  });

  it('precompiles each template from the site if it has one, else from the package', async () => {
    const site = fixtureSite();
    const out = join(tempDir(), 'out');
    const packageTemplates = installPackageTemplates(site);
    mkdirSync(join(site, 'static', 'templates'), { recursive: true });
    writeFileSync(join(site, 'static', 'templates', 'result-card-template.html'), 'site');
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    const call = readFileSync(log, 'utf8').trim().split('\n').find((line) => line.startsWith('precompileTemplates'))!.split(' ');
    expect(call[call.indexOf('--out-file') + 1]).toBe(join(out, 'js', 'precompiled-templates.js'));
    const { templateSources } = JSON.parse(readFileSync(call[call.indexOf('--config') + 1], 'utf8'));
    expect(templateSources).toEqual([
      { dir: join(site, 'static', 'templates'), htmlTemplates: ['result-card-template.html'] },
      { dir: packageTemplates, htmlTemplates: TEMPLATE_NAMES.slice(1) },
    ]);
  });

  it("passes the site's own templates config through", async () => {
    const site = fixtureSite();
    writeFileSync(join(site, `${brand.slug}.templates.json`), '{}');
    await build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) });
    const call = readFileSync(log, 'utf8').trim().split('\n').find((line) => line.startsWith('precompileTemplates'))!;
    expect(call).toContain(`--config ${join(site, `${brand.slug}.templates.json`)}`);
  });

  it('fails the templates step naming a template that neither the site nor the package has', async () => {
    const site = fixtureSite();
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/^templates failed: result-card-template\.html/);
  });

  it('bundles only the components site.json lists, and rejects a bad site.json', async () => {
    const site = fixtureSite();
    installPackageTemplates(site);
    mkdirSync(join(site, brand.projectFolder));
    const siteJson = join(site, brand.projectFolder, 'site.json');
    writeFileSync(siteJson, '{"components":["no-such-component"]}');
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/ui bundle failed.*no-such-component/);
    writeFileSync(siteJson, '{"components":"result-card"}');
    await expect(build({ siteDir: site, out: join(tempDir(), 'out'), adapter: pickAdapter(site) })).rejects.toThrow(/site\.json.*components/);
  });

  it("bundles the map plugins site.json lists from the site's project folder", async () => {
    const site = fixtureSite();
    installPackageTemplates(site);
    cpSync(new URL('../../map/test/fixtures/plugin-site', import.meta.url).pathname, join(site, brand.projectFolder), { recursive: true });
    writeFileSync(join(site, brand.projectFolder, 'site.json'), '{"components":["map"],"map":{"plugins":["map/centre-marker.ts"]}}');
    const out = join(tempDir(), 'out');
    await build({ siteDir: site, out, adapter: pickAdapter(site) });
    expect(readFileSync(join(out, `${brand.slug}-components.js`), 'utf8')).toContain('"centreMarker"');
  });

  it('reads the Hugo map plugins from the params Hugo resolves', async () => {
    const site = fixtureSite();
    installPackageTemplates(site);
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
    installPackageTemplates(site);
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

  it('stops and names the failing step', async () => {
    const site = fixtureSite();
    process.env.STUB_FAIL = 'index';
    const out = join(tempDir(), 'out');
    await expect(build({ siteDir: site, out, adapter: pickAdapter(site) })).rejects.toThrow(/^index failed/);
    expect(existsSync(join(out, `${brand.slug}-components.js`))).toBe(false);
  });

  it('refuses a site with no prebuild.json', async () => {
    const site = tempDir();
    writeFileSync(join(site, 'x'), '');
    await expect(build({ siteDir: site, out: site, adapter: pickAdapter(site) })).rejects.toThrow(/init/);
  });
});
