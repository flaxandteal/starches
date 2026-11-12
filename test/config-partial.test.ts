// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { brand, movedKeys } from '@starches/contracts';
import { CONFIG_FOLDER } from '@starches/contracts/node';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PARTIALS = join(ROOT, 'adapters/hugo/layouts/partials', brand.slug);
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the config partial');

const work = mkdtempSync(join(tmpdir(), 'config-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const BUILD_KEYS = {
  models: { 'g-1': { name: 'Place' } },
  sources: [{ resources: 'prebuild/business_data/place.json' }],
  graphs: { Place: { fields: { names: 'name_value, all' } } },
  indexes: { mine: { use: './mine.js' } },
  permissions: { Place: { '': true, secret_notes: false } },
};

const SITE_YAML = `
search: { minSearchLength: 3, index: {} }
theme: { name: default, tokens: { color: {} } }
map:
  minSearchZoom: 7
  searchPartial: my-search.html
  plugins: [map/marker.ts]
  index: { category: Type }
  presets:
    wide-view: { center: [144, -22.5], zoom: 4.5, mobileZoom: 3, basemaps: [osm] }
pages: pages
${Object.entries(BUILD_KEYS).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n')}
`;

// A page layout that renders the config block and the map element, and nothing that needs the bundles.
const LAYOUT = `{{ partial "${brand.slug}/config.html" . }}
{{ partial "${brand.slug}/map-element.html" . }}
THEME {{ partial "${brand.slug}/theme-link.html" . }}
`;

// The same config as SITE_YAML, as the config folder holds it.
const FOLDER = {
  [`${CONFIG_FOLDER}/search.yaml`]: 'search: { minSearchLength: 3, index: {} }\n',
  [`${CONFIG_FOLDER}/theme.yaml`]: 'theme:\n  name: default\n  tokens:\n    color: {}\n',
  [`${CONFIG_FOLDER}/map.yaml`]: 'map:\n  minSearchZoom: 7\n  searchPartial: my-search.html\n  plugins: [map/marker.ts]\n  index: { category: Type }\n  presets:\n    wide-view: { center: [144, -22.5], zoom: 4.5, mobileZoom: 3, basemaps: [osm] }\n',
  [`${CONFIG_FOLDER}/pages.yaml`]: 'pages: pages\n',
  [`${CONFIG_FOLDER}/prebuild.yaml`]: `models: ${JSON.stringify(BUILD_KEYS.models)}\nsources: ${JSON.stringify(BUILD_KEYS.sources)}\n`,
  [`${CONFIG_FOLDER}/indexes.yaml`]: `indexes: ${JSON.stringify(BUILD_KEYS.indexes)}\n`,
  [`${CONFIG_FOLDER}/permissions.yaml`]: `permissions: ${JSON.stringify(BUILD_KEYS.permissions)}\n`,
  [`${CONFIG_FOLDER}/graphs/Place.yaml`]: JSON.stringify(BUILD_KEYS.graphs.Place),
};

/** Builds a one-page Hugo site over the adapter's partials; returns the page, Hugo's output and the site config as the partials see it. */
function build(files: Record<string, string>, params = ''): { page: string; log: string; siteData: unknown } {
  files = { 'site.yaml': '', 'content/page.md': '---\ntitle: Page\n---\n', ...files };
  const site = mkdtempSync(join(work, 'site-'));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(site, path)), { recursive: true });
    writeFileSync(join(site, path), text);
  };
  write('layouts/_default/single.html', LAYOUT);
  write('layouts/_default/site-data.html', `{{ partial "${brand.slug}/site-data.html" . | jsonify }}`);
  write('content/site-data.md', '---\ntitle: Site data\nlayout: site-data\n---\n');
  write(`layouts/partials/${brand.slug}/theme.html`, 'THEME-LINK');
  for (const [path, text] of Object.entries(files)) write(path, text);
  const mounts = [
    ['layouts', 'layouts'],
    [PARTIALS, `layouts/partials/${brand.slug}`],
    [join(ROOT, 'data'), 'data'],
    [join(ROOT, 'adapters/hugo/config/legacy-aliases.json'), 'data/legacyaliases.json'],
    ['site.yaml', 'data/site.yaml'],
    [CONFIG_FOLDER, 'data/siteconfig'],
    ['content', 'content'],
  ];
  write('hugo.yaml', [
    'baseURL: /',
    'disableKinds: [taxonomy, term, home, rss, sitemap]',
    'module:',
    '  mounts:',
    ...mounts.map(([source, target]) => `    - { source: "${source}", target: "${target}" }`),
    params,
  ].join('\n'));
  const out = spawnSync('hugo', ['--source', site, '--destination', join(site, 'public')], { encoding: 'utf8' });
  const log = out.stdout + out.stderr;
  expect(out.status, log).toBe(0);
  const siteData = JSON.parse(readFileSync(join(site, 'public/site-data/index.html'), 'utf8'));
  return { page: readFileSync(join(site, 'public/page/index.html'), 'utf8'), log, siteData };
}

const configBlock = (page: string) => JSON.parse(page.match(/<script type="application\/json" id="[^"]+">(.*?)<\/script>/s)![1]);

// The config block of a page on a site with these Hugo params and no site.yaml.
const renderConfig = (params: string) => configBlock(build({}, `params:\n${params}`).page);

describe.skipIf(!hasHugo)('site.yaml in the Hugo adapter', () => {
  it('puts only the runtime keys of site.yaml in the page config, never the build keys', () => {
    const { page, log } = build({ 'site.yaml': SITE_YAML, 'content/page.md': '---\ntitle: Page\n---\n' });
    const config = configBlock(page);
    expect(config.map.minSearchZoom).toBe(7);
    expect(config.map.searchPartial).toBe('my-search.html');
    for (const key of [...Object.keys(BUILD_KEYS), 'pages']) expect(config).not.toHaveProperty(key);
    expect(Object.keys(config.map).sort()).toEqual(['minSearchZoom', 'plugins', 'searchPartial']);
    expect(config.search).toEqual({ minSearchLength: 3 });
    expect(config.theme).toEqual({ name: 'default' });
    expect(page).not.toContain('secret_notes');
    expect(page).toContain('THEME-LINK');
    expect(log).not.toContain('deprecated');
  });

  it('reads the config folder as the same config as site.yaml: the same page, and the same site data once flattened', () => {
    const single = build({ 'site.yaml': SITE_YAML });
    const folder = build({ 'site.yaml': '', ...FOLDER });
    expect(folder.page).toBe(single.page);
    expect(folder.siteData).toEqual(single.siteData);
    expect(single.siteData).toMatchObject({ ...BUILD_KEYS, map: { minSearchZoom: 7, presets: { 'wide-view': { zoom: 4.5 } } } });
    const config = configBlock(folder.page);
    expect(config.map.minSearchZoom).toBe(7);
    expect(config.map).not.toHaveProperty('presets');
    expect(config.theme).toEqual({ name: 'default' });
    for (const key of [...Object.keys(BUILD_KEYS), 'pages']) expect(config).not.toHaveProperty(key);
    expect(folder.page).not.toContain('secret_notes');
    const preset = build({ 'site.yaml': '', ...FOLDER, 'content/page.md': '---\ntitle: Page\nmap: wide-view\n---\n' });
    expect(preset.page).toContain('center="[144,-22.5]" zoom="4.5" mobile-zoom="3"');
  });

  it('passes the old top-level search and map keys of site.yaml to the page, where the normaliser moves them', () => {
    const config = configBlock(build({ 'site.yaml': 'minSearchZoom: 6\nmaxMapPoints: 50\n' }).page);
    expect(config).toMatchObject({ minSearchZoom: 6, maxMapPoints: 50 });
  });

  it('takes the centre, zoom and basemaps of the preset the front matter names', () => {
    const { page } = build({ 'site.yaml': SITE_YAML, 'content/page.md': '---\ntitle: Page\nmap: wide-view\n---\n' });
    expect(page).toContain('center="[144,-22.5]" zoom="4.5" mobile-zoom="3"');
    expect(configBlock(page).map.basemaps).toEqual(['osm']);
  });

  it('warns for a preset site.yaml does not have, and keeps the page front matter', () => {
    const { page, log } = build({ 'site.yaml': SITE_YAML, 'content/page.md': '---\ntitle: Page\nmap: wide-veiw\nzoom: 2\n---\n' });
    expect(page).toContain('zoom="2"');
    expect(log).toContain('front matter map: wide-veiw names no preset; add it under map.presets in site.yaml');
  });

  it('still reads the legacy params and front matter, warning once for each key with its home in site.yaml', () => {
    const { page, log } = build({
      'site.yaml': '',
      'content/page.md': '---\ntitle: Page\ncenter: "[1, 2]"\nzoom: 3\nmap_config: { pitch: 30 }\n---\n',
      'content/other.md': '---\ntitle: Other\ncenter: "[1, 2]"\n---\n',
    }, `params:\n  ${brand.slug}:\n    theme: { name: default }\n  ${brand.slug}_config:\n    minSearchZoom: 6\n  nodeConfig: { collapsedNodes: [a] }\n  default_show_full_asset: "false"`);
    expect(page).toContain('center="[1, 2]" zoom="3"');
    expect(page).toContain('THEME-LINK');
    const config = configBlock(page);
    expect(config[`${brand.slug}_config`]).toEqual({ minsearchzoom: 6 });
    expect(config.map_config).toEqual({ pitch: 30 });
    const warnings = log.split('\n').filter((line) => line.includes('deprecated')).map((line) => line.replace(/^WARN\s+/, ''));
    expect(warnings.sort()).toEqual([
      'front matter center: deprecated, set it in a preset under map.presets in site.yaml and name the preset with map: <name>',
      'front matter map_config: deprecated, set map in site.yaml instead, or a map preset for one page\'s map',
      'front matter zoom: deprecated, set it in a preset under map.presets in site.yaml and name the preset with map: <name>',
      'params.default_show_full_asset: deprecated, set asset.defaultShowFull in site.yaml instead',
      'params.nodeconfig: deprecated, set asset in site.yaml instead',
      `params.${brand.slug}.theme: deprecated, set theme in site.yaml instead`,
      `params.${brand.slug}_config.minsearchzoom: deprecated, set map.minSearchZoom in site.yaml instead`,
    ].sort());
  });

  it('links the theme once per page with no theme key, or only tokens', () => {
    const twice = `THEME {{ partial "${brand.slug}/theme-link.html" . }}{{ partial "${brand.slug}/theme-link.html" . }}\n`;
    for (const yaml of ['', 'theme: { tokens: { color: {} } }\n']) {
      const { page } = build({ 'site.yaml': yaml, 'layouts/_default/single.html': twice });
      expect(page.match(/THEME-LINK/g), yaml).toHaveLength(1);
    }
  });

  const CHROME = `{{ partial "${brand.slug}/site-header.html" . }}\n{{ partial "${brand.slug}/site-footer.html" . }}\n`;
  const attr = (page: string, name: string, attribute: string) => {
    const value = page.match(new RegExp(`<${brand.elementPrefix}-${name}[^>]* ${attribute}="([^"]*)"`))?.[1];
    return value?.replaceAll('&#34;', '"');
  };

  it('gives the header and footer the site key\'s name, logo and links', () => {
    const yaml = 'site:\n  name: Ravensfold\n  logo: { src: /logo.svg, alt: Ravensfold crest }\n  nav: [{ label: About, url: /about/ }]\n  footer: [{ label: Privacy, url: /privacy/ }]\n  search: { position: end }\n';
    const { page } = build({ 'site.yaml': yaml, 'layouts/_default/single.html': CHROME }, 'title: Hugo title\nmenus:\n  main: [{ name: Menu, url: /menu/ }]');
    expect(page).toContain(`<${brand.elementPrefix}-skip-link>`);
    expect(attr(page, 'site-header', 'name')).toBe('Ravensfold');
    expect(attr(page, 'site-header', 'logo')).toBe('/logo.svg');
    expect(attr(page, 'site-header', 'logo-alt')).toBe('Ravensfold crest');
    expect(JSON.parse(attr(page, 'site-header', 'links')!)).toEqual([{ label: 'About', url: '/about/' }]);
    expect(JSON.parse(attr(page, 'site-footer', 'links')!)).toEqual([{ label: 'Privacy', url: '/privacy/' }]);
    expect(attr(page, 'site-header', 'search-position')).toBe('end');
    expect(attr(page, 'site-header', 'search-href')).toBe('/');
    expect(attr(page, 'site-header', 'heading-href')).toBe('/');
  });

  it('falls back to the Hugo title and menus, then to the accessibility page for the footer', () => {
    const menus = 'title: Hugo title\nmenus:\n  main: [{ name: Menu, url: /menu/ }]\n  footer: [{ name: Contact, url: /contact/ }]';
    const statement = { 'content/accessibility.md': '---\ntitle: Accessibility statement\n---\n' };
    const withMenus = build({ ...statement, 'layouts/_default/single.html': CHROME }, menus).page;
    expect(attr(withMenus, 'site-header', 'name')).toBe('Hugo title');
    expect(attr(withMenus, 'site-header', 'logo')).toBeUndefined();
    expect(JSON.parse(attr(withMenus, 'site-header', 'links')!)).toEqual([{ label: 'Menu', url: '/menu/' }]);
    expect(JSON.parse(attr(withMenus, 'site-footer', 'links')!)).toEqual([{ label: 'Contact', url: '/contact/' }]);
    const bare = build({ ...statement, 'layouts/_default/single.html': CHROME }, 'title: Hugo title').page;
    expect(JSON.parse(attr(bare, 'site-header', 'links')!)).toEqual([{ label: 'Home', url: '/' }]);
    expect(attr(bare, 'site-header', 'search-position')).toBe('start');
    expect(attr(bare, 'site-header', 'heading')).toBe('Hugo title');
    expect(JSON.parse(attr(bare, 'site-footer', 'links')!)).toEqual([{ label: 'Accessibility statement', url: '/accessibility/' }]);
  });

  it('lists exactly the config schema keys, then the moved keys, as the runtime keys', () => {
    const schema = JSON.parse(readFileSync(join(ROOT, 'packages/contracts/schemas/config.schema.json'), 'utf8'));
    const listed = readFileSync(join(PARTIALS, 'runtime-keys.html'), 'utf8').match(/slice ((?:"\w+" ?)+)/)![1].match(/\w+/g);
    expect(listed).toEqual([...Object.keys(schema.properties), ...Object.keys(movedKeys)]);
  });

  it('strips exactly the build keys the site schema keeps under a runtime key', () => {
    const runtime = JSON.parse(readFileSync(join(ROOT, 'packages/contracts/schemas/config.schema.json'), 'utf8')).properties;
    const site = JSON.parse(readFileSync(join(ROOT, 'packages/contracts/schemas/site.schema.json'), 'utf8')).properties;
    const expected: Record<string, string[]> = {};
    for (const [key, node] of Object.entries<any>(site)) {
      const extra = Object.keys(node.properties ?? {}).filter((name) => runtime[key] && !(name in runtime[key].properties));
      if (extra.length > 0) expected[key] = extra;
    }
    const written = readFileSync(join(PARTIALS, 'site-config.html'), 'utf8').match(/\$buildKeys := dict (.*?) -\}\}/)![1];
    const listed: Record<string, string[]> = {};
    for (const [, key, names] of written.matchAll(/"(\w+)" \(slice ((?:"\w+" ?)+)\)/g)) listed[key] = names.match(/\w+/g)!;
    expect(listed).toEqual(expected);
  });
});

describe.skipIf(!hasHugo)('config partial node config', () => {
  it('nodeConfig reaches the block as node_config', () => {
    const config = renderConfig('  nodeConfig:\n    collapsedNodes: [a-1]');
    expect(config.node_config.collapsednodes).toEqual(['a-1']);
  });

  it('node_config still works', () => {
    const config = renderConfig('  node_config:\n    collapsedNodes: [a-1]');
    expect(config.node_config.collapsednodes).toEqual(['a-1']);
  });

  it('node_config wins key by key over nodeConfig', () => {
    const config = renderConfig(
      '  nodeConfig:\n    collapsedNodes: [a-1]\n    defaultShowFull: true\n  node_config:\n    collapsedNodes: [b-2]'
    );
    expect(config.node_config).toEqual({ collapsednodes: ['b-2'], defaultshowfull: true });
  });

  it('no node config, no key', () => {
    const config = renderConfig('  unrelated: x');
    expect(config.is_production).toBeDefined();
    expect(config).not.toHaveProperty('node_config');
  });
});
