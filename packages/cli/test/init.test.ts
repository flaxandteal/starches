import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STATEMENT_HEADINGS } from '../src/accessibility-statement.js';
import { pickAdapter } from '../src/adapter.js';
import { init } from '../src/init.js';
import { mountsSnippet } from '@starches/hugo-adapter';
import { spawnSync } from 'node:child_process';

const STUB = `import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
if (process.env.STUB_LOG) appendFileSync(process.env.STUB_LOG, args.join(' ') + '\\n');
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

/** A temp site seeded with the fixture prebuild/. */
function fixtureSite(): string {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  const site = tempDir();
  cpSync(join(fixtures, 'data', 'prebuild'), join(site, 'prebuild'), { recursive: true });
  return site;
}

beforeEach(() => {
  useStub();
});
afterEach(() => {
  delete process.env[binEnv];
});

const root = (site: string) => join(site, brand.projectFolder);

const hugoFiles = ['layouts/_default/baseof.html', 'layouts/_default/home.html', 'content/_index.md', 'content/asset.md', 'content/accessibility.md'];

describe('pickAdapter', () => {
  it('follows the flag over the site config', () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    expect(pickAdapter(site).name).toBe('hugo');
    expect(pickAdapter(site, 'plain').name).toBe('plain');
    init(site, pickAdapter(site, 'plain'));
    expect(existsSync(join(site, 'content/_index.md'))).toBe(false);
  });

  it('forces hugo on a site without a Hugo config, and rejects unknown names', () => {
    const site = fixtureSite();
    expect(pickAdapter(site).name).toBe('plain');
    expect(pickAdapter(site, 'hugo').name).toBe('hugo');
    expect(() => pickAdapter(site, 'astro')).toThrow('Unknown adapter: astro (expected hugo or plain)');
  });
});

describe('init', () => {
  it('creates the project folder from the fixture graphs', () => {
    const site = fixtureSite();
    const { created, notes } = init(site, pickAdapter(site));
    for (const file of ['pages/place.md', 'pages/person.md', 'pages/place.search.md', 'pages/person.search.md', 'components/README.md']) {
      expect(existsSync(join(root(site), file)), file).toBe(true);
    }
    expect(existsSync(join(root(site), 'search'))).toBe(false);
    expect(created).toHaveLength(8);
    expect(readFileSync(join(root(site), 'pages/place.search.md'), 'utf8')).toContain('## Searchable\n\n- name_value\n');
    expect(notes).toContain(`To use ${join(root(site), 'pages/place.search.md')}, set graphs["Place"].search to "pages/place.search.md" in site.yaml.`);
    expect(readFileSync(join(root(site), 'site.ts'), 'utf8')).toContain("from '" + brand.npmScope + "/core'");
    expect(readFileSync(join(root(site), 'pages/place.md'), 'utf8')).toContain('model: Place');
  });

  it('writes the Hugo layouts and content when there is a hugo.toml', () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    const { created } = init(site, pickAdapter(site));
    expect(created).toHaveLength(13);
    expect(readFileSync(join(site, 'layouts/_default/baseof.html'), 'utf8')).toContain(`partial "${brand.slug}/head.html"`);
    expect(readFileSync(join(site, 'layouts/_default/home.html'), 'utf8')).toContain(`partial "${brand.slug}/map.html"`);
    expect(readFileSync(join(site, 'content/_index.md'), 'utf8')).toContain('includeSearch: true\nmap: home\n');
    expect(readFileSync(join(site, 'content/asset.md'), 'utf8')).toContain('layout: asset');
    expect(readFileSync(join(site, 'hugo.toml'), 'utf8')).toBe('title = "x"\n');
  });

  it('writes a draft accessibility statement with every required section, and never overwrites it', () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    init(site, pickAdapter(site));
    const file = join(site, 'content/accessibility.md');
    const text = readFileSync(file, 'utf8');
    expect(text).toMatch(/^---\ntitle: Accessibility statement\ndraft: true\n---\n/);
    expect(STATEMENT_HEADINGS).toHaveLength(9);
    for (const heading of STATEMENT_HEADINGS) expect(text).toContain(`## ${heading}`);
    expect(text).toContain('Equality and Human Rights Commission');
    expect(text).toContain('Equality Commission for Northern Ireland');
    expect(text).toContain('NOT YET ASSESSED');
    expect(text).toContain(`built with ${brand.name}`);
    writeFileSync(file, 'edited\n');
    const { kept } = init(site, pickAdapter(site));
    expect(readFileSync(file, 'utf8')).toBe('edited\n');
    expect(kept).toContain(file);
  });

  const hasHugo = spawnSync('hugo', ['version']).status === 0;
  it.skipIf(!hasHugo)('hugo does not publish the statement while it is a draft', () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    init(site, pickAdapter(site));
    // The written layouts need the theme's partials; keep only the statement and give it a plain layout.
    for (const file of hugoFiles.filter((name) => name !== 'content/accessibility.md')) rmSync(join(site, file));
    writeFileSync(join(site, 'layouts/_default/single.html'), '{{ .Title }}');
    const build = (...extra: string[]) => {
      const dest = join(tempDir(), 'public');
      const out = spawnSync('hugo', ['--source', site, '--destination', dest, ...extra], { encoding: 'utf8' });
      expect(out.status, out.stderr).toBe(0);
      return dest;
    };
    expect(existsSync(join(build('--buildDrafts'), 'accessibility/index.html'))).toBe(true);
    expect(existsSync(join(build(), 'accessibility/index.html'))).toBe(false);
  });

  it('skips the Hugo files without a Hugo config', () => {
    const site = fixtureSite();
    init(site, pickAdapter(site));
    for (const file of hugoFiles) expect(existsSync(join(site, file)), file).toBe(false);
  });

  it('never overwrites an edited Hugo file', () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.yaml'), 'title: x\n');
    mkdirSync(join(site, 'content'));
    writeFileSync(join(site, 'content/_index.md'), 'mine\n');
    const { kept } = init(site, pickAdapter(site));
    expect(readFileSync(join(site, 'content/_index.md'), 'utf8')).toBe('mine\n');
    expect(kept).toContain(join(site, 'content/_index.md'));
  });

  it('prints mounts for the site, the root package, the wasm and the project folder', () => {
    const snippet = mountsSnippet();
    expect(snippet).toContain('noJSConfigInAssets: true');
    for (const folder of ['layouts', 'static', 'assets', 'i18n', 'data']) {
      expect(snippet).toContain(`- source: ${folder}\n      target: ${folder}`);
    }
    for (const folder of ['static', 'assets', 'data']) {
      expect(snippet).toContain(`- source: node_modules/${brand.slug}/${folder}\n      target: ${folder}`);
    }
    for (const folder of ['layouts', 'i18n', 'static/css', 'static/js']) {
      expect(snippet).toContain(`- source: node_modules/${brand.slug}/adapters/hugo/${folder}\n      target: ${folder}`);
    }
    expect(snippet).toContain('target: static/wasm/alizarin_bg.wasm');
    for (const name of ['contracts', 'core', 'pagefind', 'map', 'components']) {
      expect(snippet).toContain(`- source: node_modules/${brand.slug}/packages/${name}/src\n      target: assets/${brand.npmScope}/${name}`);
    }
    expect(snippet).toContain(`- source: ${brand.projectFolder}\n      target: assets/${brand.projectFolder}`);
  });

  it('running init twice changes nothing', () => {
    const site = fixtureSite();
    const first = init(site, pickAdapter(site));
    const before = first.created.map((file) => [file, readFileSync(file, 'utf8'), statSync(file).mtimeMs]);
    const second = init(site, pickAdapter(site));
    expect(second.created).toEqual([]);
    expect(second.kept.sort()).toEqual([...first.created].sort());
    for (const [file, bytes, mtime] of before) {
      expect(readFileSync(file as string, 'utf8')).toBe(bytes);
      expect(statSync(file as string).mtimeMs).toBe(mtime);
    }
  });

  it('never overwrites an edited file', () => {
    const site = fixtureSite();
    mkdirSync(join(root(site), 'pages'), { recursive: true });
    const page = join(root(site), 'pages/place.md');
    writeFileSync(page, 'my edits\n');
    const { kept } = init(site, pickAdapter(site));
    expect(readFileSync(page, 'utf8')).toBe('my edits\n');
    expect(kept).toContain(page);
  });

  it('writes site.yaml for a site with no config, for either adapter, and no site.json', () => {
    for (const name of ['plain', 'hugo']) {
      const site = tempDir();
      const { created } = init(site, pickAdapter(site, name));
      expect(created).toContain(join(site, 'site.yaml'));
      expect(readFileSync(join(site, 'site.yaml'), 'utf8')).toBe('sources: []\n');
      expect(existsSync(join(root(site), 'site.json'))).toBe(false);
    }
  });

  it('leaves a legacy site without site.yaml', () => {
    const site = fixtureSite();
    init(site, pickAdapter(site));
    expect(existsSync(join(site, 'site.yaml'))).toBe(false);
  });

  it('copies only missing files', () => {
    const site = tempDir();
    mkdirSync(join(site, 'prebuild'));
    writeFileSync(join(site, 'prebuild/.gitignore'), 'mine');
    init(site, pickAdapter(site));
    expect(readFileSync(join(site, 'prebuild/.gitignore'), 'utf8')).toBe('mine');
    expect(readFileSync(join(site, 'site.yaml'), 'utf8')).toBe('sources: []\n');
    expect(existsSync(join(site, 'static/templates'))).toBe(false);
  });
});
