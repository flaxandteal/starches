// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts/brand';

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
  indexes: { map: { join: 'pagefind' } },
  permissions: { Place: { '': true, secret_notes: false } },
};

const SITE_YAML = `
minSearchZoom: 7
theme: { name: public-sector }
map: { searchPartial: my-search.html, plugins: [map/marker.ts] }
presets:
  map:
    wide-view: { center: [144, -22.5], zoom: 4.5, mobileZoom: 3, basemaps: [osm] }
tokens: { color: {} }
pages: pages
${Object.entries(BUILD_KEYS).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n')}
`;

// A page layout that renders the config block and the map element, and nothing that needs the bundles.
const LAYOUT = `{{ partial "${brand.slug}/config.html" . }}
{{ partial "${brand.slug}/map-element.html" . }}
THEME {{ partial "${brand.slug}/theme-link.html" . }}
`;

/** Builds a one-page Hugo site over the adapter's partials; returns the page and Hugo's output. */
function build(files: Record<string, string>, params = ''): { page: string; log: string } {
  files = { 'site.yaml': '', 'content/page.md': '---\ntitle: Page\n---\n', ...files };
  const site = mkdtempSync(join(work, 'site-'));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(site, path)), { recursive: true });
    writeFileSync(join(site, path), text);
  };
  write('layouts/_default/single.html', LAYOUT);
  write(`layouts/partials/${brand.slug}/theme.html`, 'THEME-LINK');
  for (const [path, text] of Object.entries(files)) write(path, text);
  const mounts = [
    ['layouts', 'layouts'],
    [PARTIALS, `layouts/partials/${brand.slug}`],
    [join(ROOT, 'data'), 'data'],
    [join(ROOT, 'adapters/hugo/config/legacy-aliases.json'), 'data/legacyaliases.json'],
    ['site.yaml', 'data/site.yaml'],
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
  return { page: readFileSync(join(site, 'public/page/index.html'), 'utf8'), log };
}

const configBlock = (page: string) => JSON.parse(page.match(/<script type="application\/json" id="[^"]+">(.*?)<\/script>/s)![1]);

// The config block of a page on a site with these Hugo params and no site.yaml.
const renderConfig = (params: string) => configBlock(build({}, `params:\n${params}`).page);

describe.skipIf(!hasHugo)('site.yaml in the Hugo adapter', () => {
  it('puts only the runtime keys of site.yaml in the page config, never the build keys', () => {
    const { page, log } = build({ 'site.yaml': SITE_YAML, 'content/page.md': '---\ntitle: Page\n---\n' });
    const config = configBlock(page);
    expect(config.minSearchZoom).toBe(7);
    expect(config.map.searchPartial).toBe('my-search.html');
    for (const key of [...Object.keys(BUILD_KEYS), 'presets', 'tokens', 'pages']) expect(config).not.toHaveProperty(key);
    expect(page).not.toContain('secret_notes');
    expect(page).toContain('THEME-LINK');
    expect(log).not.toContain('deprecated');
  });

  it('takes the centre, zoom and basemaps of the preset the front matter names', () => {
    const { page } = build({ 'site.yaml': SITE_YAML, 'content/page.md': '---\ntitle: Page\nmap: wide-view\n---\n' });
    expect(page).toContain('center="[144,-22.5]" zoom="4.5" mobile-zoom="3"');
    expect(configBlock(page).map.basemaps).toEqual(['osm']);
  });

  it('warns for a preset site.yaml does not have, and keeps the page front matter', () => {
    const { page, log } = build({ 'site.yaml': SITE_YAML, 'content/page.md': '---\ntitle: Page\nmap: wide-veiw\nzoom: 2\n---\n' });
    expect(page).toContain('zoom="2"');
    expect(log).toContain('front matter map: wide-veiw names no preset; add it under presets.map in site.yaml');
  });

  it('still reads the legacy params and front matter, warning once for each key with its home in site.yaml', () => {
    const { page, log } = build({
      'site.yaml': '',
      'content/page.md': '---\ntitle: Page\ncenter: "[1, 2]"\nzoom: 3\nmap_config: { pitch: 30 }\n---\n',
      'content/other.md': '---\ntitle: Other\ncenter: "[1, 2]"\n---\n',
    }, `params:\n  ${brand.slug}:\n    theme: { name: public-sector }\n  ${brand.slug}_config:\n    minSearchZoom: 6\n  nodeConfig: { collapsedNodes: [a] }\n  default_show_full_asset: "false"`);
    expect(page).toContain('center="[1, 2]" zoom="3"');
    expect(page).toContain('THEME-LINK');
    const config = configBlock(page);
    expect(config[`${brand.slug}_config`]).toEqual({ minsearchzoom: 6 });
    expect(config.map_config).toEqual({ pitch: 30 });
    const warnings = log.split('\n').filter((line) => line.includes('deprecated')).map((line) => line.replace(/^WARN\s+/, ''));
    expect(warnings.sort()).toEqual([
      'front matter center: deprecated, set it in a preset under presets.map in site.yaml and name the preset with map: <name>',
      'front matter map_config: deprecated, set map in site.yaml instead, or a map preset for one page\'s map',
      'front matter zoom: deprecated, set it in a preset under presets.map in site.yaml and name the preset with map: <name>',
      'params.default_show_full_asset: deprecated, set asset.defaultShowFull in site.yaml instead',
      'params.nodeconfig: deprecated, set asset in site.yaml instead',
      `params.${brand.slug}.theme: deprecated, set theme in site.yaml instead`,
      `params.${brand.slug}_config.minsearchzoom: deprecated, set minSearchZoom in site.yaml instead`,
    ].sort());
  });

  it('lists exactly the config schema keys as the runtime keys', () => {
    const schema = JSON.parse(readFileSync(join(ROOT, 'packages/contracts/schemas/config.schema.json'), 'utf8'));
    const listed = readFileSync(join(PARTIALS, 'runtime-keys.html'), 'utf8').match(/slice ((?:"\w+" ?)+)/)![1].match(/\w+/g);
    expect(listed).toEqual(Object.keys(schema.properties));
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
