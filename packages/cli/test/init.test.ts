import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { CONFIG_FOLDER, readSiteFile } from '@starches/contracts/node';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { STATEMENT_HEADINGS } from '../src/accessibility-statement.js';
import { pickAdapter } from '../src/adapter.js';
import { init, siteDependencies, siteGraphs, SITE_LIBRARIES, whatToUpdate, type InitOptions } from '../src/init.js';
import { graphPermissions, homeFor, sitePermissions } from '../src/prefill.js';
import { mountsSnippet } from '@starches/hugo-adapter';
import { spawnSync } from 'node:child_process';

const tempDir = () => mkdtempSync(join(tmpdir(), 'cli-test-'));

/** A temp site seeded with the fixture prebuild/. */
function fixtureSite(): string {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  const site = tempDir();
  cpSync(join(fixtures, 'data', 'prebuild'), join(site, 'prebuild'), { recursive: true });
  return site;
}

/** A temp site holding only the fixture's Arches export (graphs, business data, collections), as a person adds it before init. */
function dataSite(): string {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  const site = tempDir();
  for (const folder of ['graphs', 'business_data', 'reference_data']) {
    cpSync(join(fixtures, 'data', 'prebuild', folder), join(site, 'prebuild', folder), { recursive: true });
  }
  rmSync(join(site, 'prebuild/business_data/place-missing-id.json'));
  return site;
}

const fixtureJson = (name: string) => {
  const fixtures = dirname(createRequire(import.meta.url).resolve(`${brand.npmScope}/fixtures/package.json`));
  return JSON.parse(readFileSync(join(fixtures, 'data', 'prebuild', name), 'utf8'));
};

// Tests never reach npm; install is covered by the e2e site build.
const run = (site: string, adapter = pickAdapter(site), options: InitOptions = {}) => init(site, adapter, { install: false, ...options });

const root = (site: string) => join(site, brand.projectFolder);

const hugoFiles = ['layouts/_default/baseof.html', 'layouts/_default/home.html', 'layouts/_default/single.html', 'content/_index.md', 'content/asset.md', 'content/accessibility.md'];

describe('pickAdapter', () => {
  it('follows the flag over the site config', async () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    expect(pickAdapter(site).name).toBe('hugo');
    expect(pickAdapter(site, 'plain').name).toBe('plain');
    await run(site, pickAdapter(site, 'plain'));
    expect(existsSync(join(site, 'content/_index.md'))).toBe(false);
  });

  it('forces hugo on a site without a Hugo config, and rejects unknown names', async () => {
    const site = fixtureSite();
    expect(pickAdapter(site).name).toBe('plain');
    expect(pickAdapter(site, 'hugo').name).toBe('hugo');
    expect(() => pickAdapter(site, 'astro')).toThrow('Unknown adapter: astro (expected hugo or plain)');
  });
});

describe('init', () => {
  it('creates the project folder from the fixture graphs', async () => {
    const site = fixtureSite();
    const { created, notes } = await run(site);
    for (const file of ['pages/place.md', 'pages/person.md', 'pages/place.search.md', 'pages/person.search.md', 'components/README.md']) {
      expect(existsSync(join(root(site), file)), file).toBe(true);
    }
    expect(existsSync(join(root(site), 'search'))).toBe(false);
    expect(created).toHaveLength(9);
    expect(readFileSync(join(root(site), 'pages/place.search.md'), 'utf8')).toContain('## Searchable\n\n- name_value\n');
    // The old note told people to set graphs[...].search, which fails the build next to the text.index and card init writes.
    expect(notes).toEqual([]);
    expect(readFileSync(join(root(site), 'site.ts'), 'utf8')).toContain("from '" + brand.npmScope + "/core'");
    expect(readFileSync(join(root(site), 'pages/place.md'), 'utf8')).toContain('model: Place\nmap: true\n');
    expect(readFileSync(join(root(site), 'pages/person.md'), 'utf8')).not.toContain('map:');
  });

  it('writes the Hugo layouts and content when there is a hugo.toml', async () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    const { created } = await run(site);
    expect(created).toHaveLength(15);
    const baseof = readFileSync(join(site, 'layouts/_default/baseof.html'), 'utf8');
    for (const part of [`partial "${brand.slug}/head.html"`, `partial "${brand.slug}/site-header.html"`, '<main id="main" tabindex="-1">', `partial "${brand.slug}/site-footer.html"`, `partial "${brand.slug}/built-file.html" "chrome"`]) expect(baseof).toContain(part);
    const single = readFileSync(join(site, 'layouts/_default/single.html'), 'utf8');
    expect(single).toContain(`<${brand.elementPrefix}-page-header heading="{{ .Title }}"`);
    expect(single).toContain(`trail="{{ partial "${brand.slug}/trail.html" . | jsonify }}"`);
    expect(readFileSync(join(site, 'layouts/_default/home.html'), 'utf8')).toContain(`partial "${brand.slug}/map.html"`);
    expect(readFileSync(join(site, 'content/_index.md'), 'utf8')).toContain('title: Heritage register\nincludeSearch: true\nmap: home\n');
    expect(readFileSync(join(site, 'content/asset.md'), 'utf8')).toContain('layout: asset');
    expect(readFileSync(join(site, 'hugo.toml'), 'utf8')).toBe('title = "x"\n');
  });

  it('writes a draft accessibility statement with every required section, and never overwrites it', async () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    await run(site);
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
    const { kept } = await run(site);
    expect(readFileSync(file, 'utf8')).toBe('edited\n');
    expect(kept).toContain(file);
  });

  const hasHugo = spawnSync('hugo', ['version']).status === 0;
  it.skipIf(!hasHugo)('hugo does not publish the statement while it is a draft', async () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.toml'), 'title = "x"\n');
    await run(site);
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

  it('skips the Hugo files without a Hugo config', async () => {
    const site = fixtureSite();
    await run(site);
    for (const file of hugoFiles) expect(existsSync(join(site, file)), file).toBe(false);
  });

  it('never overwrites an edited Hugo file', async () => {
    const site = fixtureSite();
    writeFileSync(join(site, 'hugo.yaml'), 'title: x\n');
    mkdirSync(join(site, 'content'));
    writeFileSync(join(site, 'content/_index.md'), 'mine\n');
    const { kept } = await run(site);
    expect(readFileSync(join(site, 'content/_index.md'), 'utf8')).toBe('mine\n');
    expect(kept).toContain(join(site, 'content/_index.md'));
  });

  it('prints mounts for the site, the root package and the wasm, and none for JavaScript sources, which build bundles', async () => {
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
    expect(snippet).not.toContain(`/packages/`);
    expect(snippet).not.toContain(`target: assets/${brand.projectFolder}`);
  });

  it('running init twice creates, edits and asks nothing, and leaves bytes and mtimes alone', async () => {
    const site = dataSite();
    writeFileSync(join(site, 'hugo.yaml'), 'baseURL: https://example.org/\ntitle: x\n');
    const checkout = fakeCheckout();
    const first = await run(site, undefined, { link: checkout });
    expect(first.edited).toEqual([join(site, 'hugo.yaml')]);
    // The config folder counts as one created path; check every file in it.
    const filesIn = (path: string): string[] => (statSync(path).isDirectory() ? readdirSync(path, { recursive: true, encoding: 'utf8' }).map((name) => join(path, name)).filter((file) => statSync(file).isFile()) : [path]);
    const touched = [...first.created, ...first.edited].filter((file) => !lstatSync(file).isSymbolicLink()).flatMap(filesIn);
    const before = touched.map((file) => [file, readFileSync(file, 'utf8'), statSync(file).mtimeMs] as const);
    const ask = vi.fn(async () => true);
    const second = await run(site, undefined, { link: checkout, ask });
    expect(second.created).toEqual([]);
    expect(second.edited).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
    expect(second.kept.sort()).toEqual([...first.created, ...first.edited].sort());
    for (const [file, bytes, mtime] of before) {
      expect(readFileSync(file, 'utf8')).toBe(bytes);
      expect(statSync(file).mtimeMs).toBe(mtime);
    }
  });

  it('never overwrites an edited file', async () => {
    const site = fixtureSite();
    mkdirSync(join(root(site), 'pages'), { recursive: true });
    const page = join(root(site), 'pages/place.md');
    writeFileSync(page, 'my edits\n');
    const { kept } = await run(site);
    expect(readFileSync(page, 'utf8')).toBe('my edits\n');
    expect(kept).toContain(page);
  });

  it('writes the config folder from the data for either adapter, and keeps an existing site.yaml or folder', async () => {
    for (const name of ['plain', 'hugo']) {
      const site = dataSite();
      const { created } = await run(site, pickAdapter(site, name));
      expect(created).toContain(join(site, CONFIG_FOLDER));
      expect(existsSync(join(site, 'site.yaml'))).toBe(false);
      expect(Object.keys(readSiteFile(site).config.models)).toHaveLength(3);
      expect(existsSync(join(root(site), 'site.json'))).toBe(false);
    }
    const site = dataSite();
    writeFileSync(join(site, 'site.yaml'), 'sources: []\n');
    const { kept } = await run(site);
    expect(kept).toContain(join(site, 'site.yaml'));
    expect(readFileSync(join(site, 'site.yaml'), 'utf8')).toBe('sources: []\n');
    expect(existsSync(join(site, CONFIG_FOLDER))).toBe(false);
    const folder = dataSite();
    mkdirSync(join(folder, CONFIG_FOLDER), { recursive: true });
    writeFileSync(join(folder, CONFIG_FOLDER, 'prebuild.yaml'), 'sources: []\n');
    expect((await run(folder)).kept).toContain(join(folder, CONFIG_FOLDER));
    expect(readdirSync(join(folder, CONFIG_FOLDER))).toEqual(['prebuild.yaml']);
  });

  it('writes one file per feature, the data keys in prebuild.yaml, each graph in graphs/ and commented examples, all read back without warnings', async () => {
    const site = dataSite();
    await run(site);
    const folder = join(site, CONFIG_FOLDER);
    expect(readdirSync(folder).sort()).toEqual(['components.yaml', 'graphs', 'map.yaml', 'permissions.yaml', 'prebuild.yaml', 'search.yaml', 'theme.yaml']);
    expect(Object.keys(parse(readFileSync(join(folder, 'prebuild.yaml'), 'utf8')))).toEqual(['models', 'sources', 'referenceSources']);
    expect(readFileSync(join(folder, 'components.yaml'), 'utf8')).toBe(`# Every ${brand.name} component is included; list names instead to ship only those.\n\ncomponents: "*"\n`);
    expect(readFileSync(join(folder, 'theme.yaml'), 'utf8')).toContain('#   tokens:\n#     color:\n#       text:\n');
    const { config, warnings } = readSiteFile(site);
    expect(readdirSync(join(folder, 'graphs'))).toContain('Place.yaml');
    expect(readdirSync(join(folder, 'graphs')).sort()).toEqual(Object.keys(config.graphs).map((name) => `${name}.yaml`).sort());
    expect(config.map.minSearchZoom).toBe(6);
    expect(config.components).toBe('*');
    expect(config).not.toHaveProperty('indexes');
    expect(warnings).toEqual([]);
  });

  it('writes no site config without graphs, and says to add the data', async () => {
    const site = tempDir();
    const { created, notes } = await run(site);
    expect(created).not.toContain(join(site, CONFIG_FOLDER));
    expect(created).toContain(join(site, 'package.json'));
    expect(notes.join('\n')).toContain('add your Arches export to prebuild/ and run init again');
  });

  it('leaves a legacy site without site.yaml', async () => {
    const site = fixtureSite();
    const { created } = await run(site);
    expect(created).toContain(join(site, 'package.json'));
    expect(existsSync(join(site, 'site.yaml'))).toBe(false);
    expect(existsSync(join(site, CONFIG_FOLDER))).toBe(false);
  });

  it('writes prebuild/.gitignore only where missing', async () => {
    const site = dataSite();
    writeFileSync(join(site, 'prebuild/.gitignore'), 'mine');
    await run(site);
    expect(readFileSync(join(site, 'prebuild/.gitignore'), 'utf8')).toBe('mine');
    const fresh = dataSite();
    await run(fresh);
    expect(readFileSync(join(fresh, 'prebuild/.gitignore'), 'utf8')).toContain('business_data\n');
    expect(existsSync(join(fresh, 'static/templates'))).toBe(false);
  });

  it('names the page file of a model with an underscore as the builder reads it', async () => {
    const site = dataSite();
    const file = join(site, 'prebuild/graphs/resource_models/Place.json');
    const json = JSON.parse(readFileSync(file, 'utf8'));
    delete json.graph[0].slug;
    json.graph[0].name = { en: 'Heritage_Asset' };
    writeFileSync(file, JSON.stringify(json));
    await run(site);
    expect(readFileSync(join(root(site), 'pages/heritage-asset.md'), 'utf8')).toContain('model: Heritage_Asset');
  });

  it('lists what to update in order, the accessibility statement only where init wrote one', async () => {
    const site = dataSite();
    expect(whatToUpdate(site).map((line) => line.split(' ')[0])).toEqual(['permissions', 'graphs', 'map.presets.home', `${CONFIG_FOLDER}/:`]);
    writeFileSync(join(site, 'hugo.yaml'), 'title: x\n');
    await run(site);
    expect(whatToUpdate(site).map((line) => line.split(' ')[0])).toEqual(['permissions', 'graphs', 'map.presets.home', `${join(site, 'content/accessibility.md')}:`, `${CONFIG_FOLDER}/:`]);
  });
});

/** A stand-in checkout with a scoped and an unscoped package and npm's hidden lock file. */
function fakeCheckout(): string {
  const checkout = tempDir();
  mkdirSync(join(checkout, 'node_modules/@scope/scoped'), { recursive: true });
  mkdirSync(join(checkout, 'node_modules/plain-pkg'), { recursive: true });
  writeFileSync(join(checkout, 'node_modules/.package-lock.json'), '{}');
  return checkout;
}

describe('detection', () => {
  it('picks hugo for a Hugo config, plain for an empty folder or a package.json alone', () => {
    const hugo = tempDir();
    writeFileSync(join(hugo, 'hugo.yaml'), 'title: x\n');
    expect(pickAdapter(hugo).name).toBe('hugo');
    const empty = tempDir();
    expect(pickAdapter(empty).name).toBe('plain');
    const js = tempDir();
    writeFileSync(join(js, 'package.json'), '{}');
    expect(pickAdapter(js).name).toBe('plain');
  });

  it.each(['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'astro.config.cjs'])('stops on an Astro site (%s), unless --adapter names one', (config) => {
    const site = tempDir();
    writeFileSync(join(site, 'package.json'), '{}');
    writeFileSync(join(site, config), 'export default {};\n');
    expect(() => pickAdapter(site)).toThrow("Astro isn't supported yet; use `--adapter plain` for the bundle only.");
    expect(pickAdapter(site, 'plain').name).toBe('plain');
    expect(pickAdapter(site, 'hugo').name).toBe('hugo');
  });

  it('--adapter overrides a Hugo site and an empty one', () => {
    const hugo = tempDir();
    writeFileSync(join(hugo, 'hugo.toml'), 'title = "x"\n');
    expect(pickAdapter(hugo, 'plain').name).toBe('plain');
    expect(pickAdapter(tempDir(), 'hugo').name).toBe('hugo');
  });
});

describe('Hugo config', () => {
  const STOCK = 'baseURL: https://example.org/\nlanguageCode: en-us\ntitle: My New Hugo Site\n';
  const CUSTOM = 'baseURL: https://example.org/\ntitle: x\ntheme: mine\nparams:\n  colour: red\n';
  const mountsIn = (site: string) => parse(readFileSync(join(site, 'hugo.yaml'), 'utf8')).module?.mounts ?? [];
  const wanted = parse(mountsSnippet()).module.mounts;

  function hugoSite(config: string, file = 'hugo.yaml'): string {
    const site = dataSite();
    writeFileSync(join(site, file), config);
    return site;
  }

  it('edits a stock config without asking, and sets the placeholder baseURL to /', async () => {
    const site = hugoSite(STOCK);
    const ask = vi.fn(async () => false);
    const { edited } = await run(site, undefined, { ask });
    expect(ask).not.toHaveBeenCalled();
    expect(edited).toEqual([join(site, 'hugo.yaml')]);
    expect(mountsIn(site)).toEqual(wanted);
    const config = parse(readFileSync(join(site, 'hugo.yaml'), 'utf8'));
    expect(config).toMatchObject({ baseURL: '/', languageCode: 'en-us', title: 'My New Hugo Site', build: { noJSConfigInAssets: true } });
  });

  it('asks before editing a config with other keys: yes edits, no leaves it alone', async () => {
    const yes = hugoSite(CUSTOM);
    const askYes = vi.fn(async () => true);
    await run(yes, undefined, { ask: askYes });
    expect(askYes).toHaveBeenCalledTimes(1);
    expect(askYes.mock.calls[0]).toEqual([expect.stringContaining('it also sets theme, params')]);
    expect(askYes.mock.calls[0]).toEqual([expect.stringContaining('continue? [y/N]')]);
    expect(mountsIn(yes)).toEqual(wanted);
    expect(parse(readFileSync(join(yes, 'hugo.yaml'), 'utf8')).params).toEqual({ colour: 'red' });

    const no = hugoSite(CUSTOM);
    const askNo = vi.fn(async () => false);
    const { edited, notes } = await run(no, undefined, { ask: askNo });
    expect(askNo).toHaveBeenCalledTimes(1);
    expect(edited).toEqual([]);
    expect(readFileSync(join(no, 'hugo.yaml'), 'utf8')).toBe(CUSTOM);
    expect(notes.join('\n')).toContain(mountsSnippet());
  });

  it('--yes edits a config with other keys without asking, and appends to its own mounts', async () => {
    const site = hugoSite(`${CUSTOM}module:\n  mounts:\n    - source: mine\n      target: assets/mine\n`);
    const ask = vi.fn(async () => false);
    const { edited, notes } = await run(site, undefined, { yes: true, ask });
    expect(ask).not.toHaveBeenCalled();
    expect(edited).toEqual([join(site, 'hugo.yaml')]);
    expect(notes.join('\n')).toContain('it also sets theme, params, module');
    expect(mountsIn(site)).toEqual([{ source: 'mine', target: 'assets/mine' }, ...wanted]);
  });

  it('prints the snippet for a config with other keys when nobody can answer', async () => {
    const site = hugoSite(CUSTOM);
    const { edited, notes } = await run(site);
    expect(edited).toEqual([]);
    expect(readFileSync(join(site, 'hugo.yaml'), 'utf8')).toBe(CUSTOM);
    expect(notes.join('\n')).toContain('Run init again with --yes');
    expect(notes.join('\n')).toContain(`add to your Hugo config:\n\n${mountsSnippet()}`);
  });

  it('prints the snippet for a TOML config, with the YAML hint, and leaves it alone', async () => {
    const site = hugoSite('title = "x"\n', 'hugo.toml');
    const { edited, notes } = await run(site, undefined, { yes: true });
    expect(edited).toEqual([]);
    expect(readFileSync(join(site, 'hugo.toml'), 'utf8')).toBe('title = "x"\n');
    expect(notes.join('\n')).toContain(mountsSnippet());
    expect(notes.join('\n')).toContain('hugo new site --format yaml');
  });

  it('keeps a config that already has the mounts, asking nothing', async () => {
    const site = hugoSite(CUSTOM);
    await run(site, undefined, { yes: true });
    const bytes = readFileSync(join(site, 'hugo.yaml'), 'utf8');
    const ask = vi.fn(async () => true);
    const { edited, kept } = await run(site, undefined, { ask });
    expect(ask).not.toHaveBeenCalled();
    expect(edited).toEqual([]);
    expect(kept).toContain(join(site, 'hugo.yaml'));
    expect(readFileSync(join(site, 'hugo.yaml'), 'utf8')).toBe(bytes);
  });
});

describe('site libraries and --link', () => {
  it('creates package.json with the packages and site libraries', async () => {
    const site = tempDir();
    const { created } = await run(site);
    expect(created).toContain(join(site, 'package.json'));
    const dependencies = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8')).dependencies;
    expect(Object.keys(dependencies)).toEqual([...['cli', 'core', 'components', 'pagefind', 'record', 'map', 'search'].map((name) => `${brand.npmScope}/${name}`), ...Object.keys(SITE_LIBRARIES)]);
    expect(dependencies['maplibre-gl']).toBe('~5.24.0');
  });

  it('leaves the map packages and libraries out when map.index is false, and adds the relations package when relations is set', () => {
    const names = Object.keys(siteDependencies({ map: { index: false }, relations: { wasmModule: '/ros.js' } }));
    expect(names).toEqual([...['cli', 'core', 'components', 'pagefind', 'record', 'ros-madair'].map((name) => `${brand.npmScope}/${name}`), 'swiper', 'html-to-pdfmake']);
  });

  it('writes only the site libraries for a linked checkout, which provides the packages', () => {
    expect(siteDependencies({}, true)).toEqual(SITE_LIBRARIES);
  });

  it('adds only the missing libraries to an existing package.json, keeping its own versions', async () => {
    const site = tempDir();
    writeFileSync(join(site, 'package.json'), JSON.stringify({ name: 'mine', dependencies: { swiper: '^11.0.0', lodash: '^4.0.0' } }));
    const { edited } = await run(site);
    expect(edited).toEqual([join(site, 'package.json')]);
    const pkg = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('mine');
    expect(pkg.dependencies).toEqual({ ...siteDependencies({}), swiper: '^11.0.0', lodash: '^4.0.0' });
  });

  it('links the checkout as its package and each of its packages the site lacks, but not npm files', async () => {
    const site = tempDir();
    const checkout = fakeCheckout();
    mkdirSync(join(site, 'node_modules/plain-pkg'), { recursive: true });
    const { created, notes } = await run(site, undefined, { link: checkout });
    expect(created).toContain(join(site, 'node_modules', brand.slug));
    expect(readlinkSync(join(site, 'node_modules', brand.slug))).toBe(checkout);
    expect(readlinkSync(join(site, 'node_modules/@scope/scoped'))).toBe(join(checkout, 'node_modules/@scope/scoped'));
    expect(lstatSync(join(site, 'node_modules/plain-pkg')).isSymbolicLink()).toBe(false);
    expect(existsSync(join(site, 'node_modules/.package-lock.json'))).toBe(false);
    expect(notes).toContain(`linked 1 packages from ${join(checkout, 'node_modules')}`);
  });
});

describe('prefill', () => {
  async function prefilled() {
    const site = dataSite();
    await run(site);
    return { site, config: readSiteFile(site).config };
  }

  it('fills models, sources, graphs.Place and permissions as the hand-filled fixture config has them', async () => {
    const { config } = await prefilled();
    const legacy = fixtureJson('prebuild.json');
    expect(config.models).toEqual(fixtureJson('graphs.json').models);

    const byFile = (sources: { resources: string }[]) => [...sources].sort((a, b) => a.resources.localeCompare(b.resources));
    const withoutPrefix = (sources: Record<string, unknown>[]) => byFile(sources.map(({ slugPrefix, ...rest }) => rest) as { resources: string }[]);
    expect(withoutPrefix(config.sources)).toEqual(withoutPrefix(legacy.sources));
    expect(config.sources.map((source: { slugPrefix: string }) => source.slugPrefix)).toEqual(['PERSON_PRIVATE_', 'PERSON_', 'PLACE_PRIVATE_', 'PLACE_PUBLIC_']);

    const hand = legacy.graphs.Place;
    expect(config.graphs.Place).toEqual({
      fields: { names: hand.fields.names, excerpt: 'description, the first', geometry: hand.fields.geometry },
      geometry: hand.geometry,
      text: { index: ['names', 'excerpt'] },
      card: ['names', 'excerpt'],
    });
    expect(config.graphs.Person).toEqual({ fields: { names: 'person_name, all' }, text: { index: ['names'] }, card: ['names'] });

    expect(config.permissions.Place).toEqual({ ...fixtureJson('permissions.json').Place, descriptions: true });
    expect(config.permissions.Person).toEqual({ '': true, person_name: true, person_role: true });
    expect(JSON.stringify(config.graphs)).not.toContain('"search"');
    for (const model of Object.values(config.permissions)) expect(typeof model).toBe('object');
  });

  it('lists as referenceSources the business data files whose records other records link to', async () => {
    const { config } = await prefilled();
    expect([...config.referenceSources].sort()).toEqual(['prebuild/business_data/person-private\\.json$', 'prebuild/business_data/person\\.json$']);
    const pattern = new RegExp(config.referenceSources[0]);
    expect(pattern.test('prebuild/business_data/place-public.json')).toBe(false);
  });

  it('frames the business data geometry, or falls back to a neutral view', async () => {
    const { config } = await prefilled();
    expect(config.map.presets.home).toEqual({ center: [-6.813, 54.497], zoom: 11 });
    expect(homeFor(undefined)).toEqual({ center: [0, 20], zoom: 2 });
    expect(homeFor([1, 2, 1, 2])).toEqual({ center: [1, 2], zoom: 14 });
  });

  it('takes names and excerpt from the descriptors, with no guess comment, and zoom 6', async () => {
    const site = dataSite();
    const file = join(site, 'prebuild/graphs/resource_models/Person.json');
    const json = JSON.parse(readFileSync(file, 'utf8'));
    const graph = json.graph?.[0] ?? json;
    const nodegroup = (alias: string) => graph.nodes.find((node: any) => node.alias === alias).nodegroup_id;
    graph.nodes.find((node: any) => node.alias === 'person_role').datatype = 'string';
    graph.functions_x_graphs = [
      {
        config: {
          descriptor_types: {
            name: { nodegroup_id: nodegroup('person_role'), string_template: '<Person Role>' },
            description: { nodegroup_id: nodegroup('person_name'), string_template: '<Person Name>' },
          },
        },
      },
    ];
    writeFileSync(file, JSON.stringify(json));
    await run(site);
    const { config } = readSiteFile(site);
    expect(config.graphs.Person).toEqual({
      fields: { names: 'person_role, all', excerpt: 'person_name, the first' },
      text: { index: ['names', 'excerpt'] },
      card: ['names', 'excerpt'],
    });
    const text = readFileSync(join(site, CONFIG_FOLDER, 'graphs/Person.yaml'), 'utf8');
    expect(text).toContain('names: person_role, all\n');
    expect(text).not.toMatch(/names:.*# a guess/);
    expect(config.map.minSearchZoom).toBe(6);
  });

  it('comments every guessed field as a guess', async () => {
    const { site } = await prefilled();
    const text = readFileSync(join(site, CONFIG_FOLDER, 'graphs/Place.yaml'), 'utf8');
    expect(text).toContain('names: name_value, all # a guess');
    expect(text).toContain('geometry: geometry_feature # a guess');
  });

  it('drops a nodegroup from permissions once the page file no longer shows it', async () => {
    const { site, config } = await prefilled();
    const graphs = siteGraphs(site);
    expect(sitePermissions(site, graphs, config.graphs).Place.register).toBe(true);
    const page = join(root(site), 'pages/place.md');
    writeFileSync(page, readFileSync(page, 'utf8').replace('- Register: register\n', ''));
    const permissions = sitePermissions(site, graphs, config.graphs).Place;
    expect(permissions.names).toBe(true);
    expect(permissions).not.toHaveProperty('register');
  });

  it('lists the parent nodegroups a nested one is reached through', () => {
    const place = siteGraphs(dataSite()).find(({ file }) => file === 'Place')!.graph;
    const details = place.nodes.find((node) => node.alias === 'classification_types')!.nodegroup_id!;
    expect(graphPermissions(place, new Set([details]))).toEqual({ '': true, classifications: true, classification_details: true });
  });
});
