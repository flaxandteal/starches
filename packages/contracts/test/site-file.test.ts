import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand.js';
import { CONFIG_FOLDER, loadSiteFile, readSiteFile } from '../src/site-file.js';

function site(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'site-file-'));
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), typeof contents === 'string' ? contents : JSON.stringify(contents));
  }
  return dir;
}

const LEGACY = {
  'prebuild/prebuild.json': { sources: [{ resources: 'a.json' }], search: { cards: { store: 'sharded' } } },
  'prebuild/graphs.json': { models: { g1: { name: 'Place' } } },
  'prebuild/permissions.json': { Place: { '': true } },
  [`${brand.projectFolder}/site.json`]: { components: ['map'] },
  [`${brand.projectFolder}/theme/tokens.json`]: { color: { text: {} } },
};

describe('readSiteFile', () => {
  it('reads every key from site.yaml with no warnings', () => {
    const dir = site({ 'site.yaml': 'map: { minSearchZoom: 7 }\nsources:\n  - resources: a.json\nmodels:\n  g1: { name: Place }\npermissions:\n  Place: { "": true }\n' });
    const { config, files, warnings } = readSiteFile(dir);
    expect(config).toEqual({ map: { minSearchZoom: 7 }, sources: [{ resources: 'a.json' }], models: { g1: { name: 'Place' } }, permissions: { Place: { '': true } } });
    expect(files).toEqual([join(dir, 'site.yaml')]);
    expect(warnings).toEqual([]);
  });

  it('still reads a legacy-only site, warning once for each key with its home in site.yaml', () => {
    const { config, warnings } = readSiteFile(site(LEGACY));
    expect(config).toEqual({
      sources: [{ resources: 'a.json' }],
      search: { cards: { store: 'sharded' } },
      models: { g1: { name: 'Place' } },
      permissions: { Place: { '': true } },
      components: ['map'],
      theme: { tokens: { color: { text: {} } } },
    });
    expect(warnings).toEqual([
      'prebuild/prebuild.json: deprecated, move sources to site.yaml',
      'prebuild/prebuild.json: deprecated, move search to site.yaml',
      'prebuild/graphs.json: deprecated, move models to site.yaml',
      `${brand.projectFolder}/site.json: deprecated, move components to site.yaml`,
      `${brand.projectFolder}/theme/tokens.json: deprecated, move theme to site.yaml`,
      'prebuild/permissions.json: deprecated, move permissions to site.yaml',
    ]);
  });

  it('lets site.yaml win over the legacy files, key by key', () => {
    const { config } = readSiteFile(site({ ...LEGACY, 'site.yaml': 'components: [result-card]\nsearch:\n  cards: { shardSize: 5 }\n' }));
    expect(config.components).toEqual(['result-card']);
    expect(config.search).toEqual({ cards: { store: 'sharded', shardSize: 5 } });
    expect(config.sources).toEqual([{ resources: 'a.json' }]);
  });

  it('reads permissions from the file permissionsFile names', () => {
    const { config, warnings } = readSiteFile(site({ 'site.yaml': 'permissionsFile: private/permissions.json\n', 'private/permissions.json': { Place: true } }));
    expect(config.permissions).toEqual({ Place: true });
    expect(warnings).toEqual([]);
  });

  it('rejects a key the site schema does not know, and a bad value, naming each', () => {
    const dir = site({ 'site.yaml': 'minSearchZom: 7\nmap:\n  presets:\n    wide: { center: [1] }\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, 'site.yaml')}: minSearchZom: unknown key; map.presets.wide.center: must NOT have fewer than 2 items`);
  });

  it('refuses the built-in indexers under indexes, naming where they are set', () => {
    const dir = site({ 'site.yaml': 'indexes:\n  map: { join: pagefind }\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, 'site.yaml')}: indexes.map: not allowed; The site's own indexers by name`);
    expect(() => readSiteFile(dir)).toThrow('The built-in indexers are set under map.index and search.index');
  });

  it('refuses indexes.cards, naming search.cards, and reads it there', () => {
    const dir = site({ 'site.yaml': 'indexes:\n  cards: { store: sharded }\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, 'site.yaml')}: indexes.cards: not allowed; The site's own indexers by name`);
    expect(() => readSiteFile(dir)).toThrow("The card store's options are search.cards");
    expect(readSiteFile(site({ 'site.yaml': 'search:\n  cards: { store: sharded, shardSize: 5 }\n' })).config).toEqual({ search: { cards: { store: 'sharded', shardSize: 5 } } });
    expect(() => readSiteFile(site({ 'site.yaml': 'search:\n  cards: { store: zipped }\n' }))).toThrow('search.cards.store');
  });

  it('refuses the keys that moved into their feature', () => {
    const dir = site({ 'site.yaml': 'search: { minSearchZoom: 7 }\npresets: {}\ntokens: {}\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, 'site.yaml')}: presets: unknown key; tokens: unknown key; search.minSearchZoom: unknown key`);
  });

  it('moves the old top-level search and map keys to their homes, warning for each', () => {
    const { config, warnings } = readSiteFile(site({ 'site.yaml': 'minSearchZoom: 7\nminSearchLength: 3\nallowSearchContext: false\nmaxMapPoints: 99\nmap: { pitch: 30 }\n' }));
    expect(config).toEqual({ search: { minSearchLength: 3, allowSearchContext: false }, map: { pitch: 30, minSearchZoom: 7, maxMapPoints: 99 } });
    expect(warnings).toEqual([
      'site.yaml: minSearchZoom: deprecated, move it to map.minSearchZoom',
      'site.yaml: minSearchLength: deprecated, move it to search.minSearchLength',
      'site.yaml: allowSearchContext: deprecated, move it to search.allowSearchContext',
      'site.yaml: maxMapPoints: deprecated, move it to map.maxMapPoints',
    ]);
    expect(readSiteFile(site({ 'site.yaml': 'minSearchZoom: 7\nmap: { minSearchZoom: 5 }\n' })).config.map).toEqual({ minSearchZoom: 5 });
  });

  it('returns no files for a site with no config', () => {
    expect(readSiteFile(site({}))).toEqual({ config: {}, files: [], warnings: [] });
  });
});

describe('loadSiteFile', () => {
  it('prints the warnings the first time a process reads the site only', () => {
    const dir = site(LEGACY);
    const printed: string[] = [];
    loadSiteFile(dir, (message) => printed.push(message));
    loadSiteFile(dir, (message) => printed.push(message));
    expect(printed).toHaveLength(6);
  });
});

const folder = (name: string) => join(CONFIG_FOLDER, name);

const FOLDER = {
  [folder('search.yaml')]: 'search:\n  minSearchLength: 3\n',
  [folder('map.yaml')]: 'map:\n  minSearchZoom: 7\n  presets:\n    home: { center: [1, 2], zoom: 3 }\n',
  [folder('theme.yaml')]: '# theme:\n#   name: default\n',
  [folder('prebuild.yaml')]: 'sources:\n  - resources: a.json\nmodels:\n  g1: { name: Place }\nallowMissingIds: true\n',
  [folder('permissions.yaml')]: 'permissions:\n  Place: { "": true }\n',
  [folder('graphs.yaml')]: 'graphs:\n  "*": { text: { index: [names] } }\n',
  [folder('graphs/Place.yaml')]: 'fields: { names: name_value }\n',
  [folder('notes.md')]: 'not config',
};

const SINGLE = `search:
  minSearchLength: 3
map:
  minSearchZoom: 7
  presets:
    home: { center: [1, 2], zoom: 3 }
sources:
  - resources: a.json
models:
  g1: { name: Place }
allowMissingIds: true
permissions:
  Place: { "": true }
graphs:
  "*": { text: { index: [names] } }
  Place: { fields: { names: name_value } }
`;

describe('readSiteFile with the config folder', () => {
  it('reads the folder into the shape site.yaml has, merging graphs/<name>.yaml into graphs', () => {
    const dir = site(FOLDER);
    const { config, files, warnings } = readSiteFile(dir);
    expect(config).toEqual(readSiteFile(site({ 'site.yaml': SINGLE })).config);
    expect(config.graphs).toEqual({ '*': { text: { index: ['names'] } }, Place: { fields: { names: 'name_value' } } });
    expect(config.map).toEqual({ minSearchZoom: 7, presets: { home: { center: [1, 2], zoom: 3 } } });
    expect(files).toHaveLength(7);
    expect(files).toContain(join(dir, folder('graphs/Place.yaml')));
    expect(warnings).toEqual([]);
  });

  it('lays the folder over the legacy files, as site.yaml is', () => {
    const { config, warnings } = readSiteFile(site({ ...LEGACY, ...FOLDER }));
    expect(config.search).toEqual({ minSearchLength: 3, cards: { store: 'sharded' } });
    expect(config.sources).toEqual([{ resources: 'a.json' }]);
    expect(warnings).toContain('prebuild/prebuild.json: deprecated, move search to site.yaml');
  });

  it('refuses a site with both site.yaml and the folder', () => {
    const dir = site({ ...FOLDER, 'site.yaml': 'components: "*"\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, 'site.yaml')} and ${join(dir, CONFIG_FOLDER)}/ both hold site config; keep one`);
  });

  it('refuses a key set in two files, naming both', () => {
    const models = site({ ...FOLDER, [folder('models.yaml')]: 'models:\n  g2: { name: Other }\n' });
    expect(() => readSiteFile(models)).toThrow(`models is set in both ${join(models, folder('models.yaml'))} and ${join(models, folder('prebuild.yaml'))}`);
    const graph = site({ ...FOLDER, [folder('graphs.yaml')]: 'graphs:\n  Place: { card: [names] }\n' });
    expect(() => readSiteFile(graph)).toThrow(`graphs.Place is set in both ${join(graph, folder('graphs/Place.yaml'))} and ${join(graph, folder('graphs.yaml'))}`);
  });

  it('refuses a file holding a key it is not named after, and a page key in prebuild.yaml', () => {
    const extra = site({ [folder('map.yaml')]: 'map: { pitch: 30 }\nmodels: {}\n' });
    expect(() => readSiteFile(extra)).toThrow(`${join(extra, folder('map.yaml'))}: models goes in models.yaml or prebuild.yaml; each file holds only the key it is named after`);
    const data = site({ [folder('prebuild.yaml')]: 'theme: { name: default }\n' });
    expect(() => readSiteFile(data)).toThrow(`${join(data, folder('prebuild.yaml'))}: theme reaches the page, so it goes in theme.yaml`);
  });

  it('checks each file against the site schema, naming the file', () => {
    const dir = site({ [folder('map.yaml')]: 'map: { pitch: high }\n', [folder('graphs/Place.yaml')]: 'feilds: {}\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, folder('graphs/Place.yaml'))}: graphs.Place.feilds: unknown key`);
    const map = site({ [folder('map.yaml')]: 'map: { pitch: high }\n' });
    expect(() => readSiteFile(map)).toThrow(`${join(map, folder('map.yaml'))}: map.pitch: must be number`);
  });
});
