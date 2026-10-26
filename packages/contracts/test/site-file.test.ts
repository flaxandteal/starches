import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brand } from '../src/brand.js';
import { loadSiteFile, readSiteFile } from '../src/site-file.js';

function site(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'site-file-'));
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), typeof contents === 'string' ? contents : JSON.stringify(contents));
  }
  return dir;
}

const LEGACY = {
  'prebuild/prebuild.json': { sources: [{ resources: 'a.json' }], indexes: { map: { join: 'pagefind' } } },
  'prebuild/graphs.json': { models: { g1: { name: 'Place' } } },
  'prebuild/permissions.json': { Place: { '': true } },
  [`${brand.projectFolder}/site.json`]: { components: ['map'] },
  [`${brand.projectFolder}/theme/tokens.json`]: { color: { text: {} } },
};

describe('readSiteFile', () => {
  it('reads every key from site.yaml with no warnings', () => {
    const dir = site({ 'site.yaml': 'minSearchZoom: 7\nsources:\n  - resources: a.json\nmodels:\n  g1: { name: Place }\npermissions:\n  Place: { "": true }\n' });
    const { config, files, warnings } = readSiteFile(dir);
    expect(config).toEqual({ minSearchZoom: 7, sources: [{ resources: 'a.json' }], models: { g1: { name: 'Place' } }, permissions: { Place: { '': true } } });
    expect(files).toEqual([join(dir, 'site.yaml')]);
    expect(warnings).toEqual([]);
  });

  it('still reads a legacy-only site, warning once for each key with its home in site.yaml', () => {
    const { config, warnings } = readSiteFile(site(LEGACY));
    expect(config).toEqual({
      sources: [{ resources: 'a.json' }],
      indexes: { map: { join: 'pagefind' } },
      models: { g1: { name: 'Place' } },
      permissions: { Place: { '': true } },
      components: ['map'],
      tokens: { color: { text: {} } },
    });
    expect(warnings).toEqual([
      'prebuild/prebuild.json: deprecated, move sources to site.yaml',
      'prebuild/prebuild.json: deprecated, move indexes to site.yaml',
      'prebuild/graphs.json: deprecated, move models to site.yaml',
      `${brand.projectFolder}/site.json: deprecated, move components to site.yaml`,
      `${brand.projectFolder}/theme/tokens.json: deprecated, move tokens to site.yaml`,
      'prebuild/permissions.json: deprecated, move permissions to site.yaml',
    ]);
  });

  it('lets site.yaml win over the legacy files, key by key', () => {
    const { config } = readSiteFile(site({ ...LEGACY, 'site.yaml': 'components: [result-card]\nindexes:\n  map: { category: Type }\n' }));
    expect(config.components).toEqual(['result-card']);
    expect(config.indexes).toEqual({ map: { join: 'pagefind', category: 'Type' } });
    expect(config.sources).toEqual([{ resources: 'a.json' }]);
  });

  it('reads permissions from the file permissionsFile names', () => {
    const { config, warnings } = readSiteFile(site({ 'site.yaml': 'permissionsFile: private/permissions.json\n', 'private/permissions.json': { Place: true } }));
    expect(config.permissions).toEqual({ Place: true });
    expect(warnings).toEqual([]);
  });

  it('rejects a key the site schema does not know, and a bad value, naming each', () => {
    const dir = site({ 'site.yaml': 'minSearchZom: 7\npresets:\n  map:\n    wide: { center: [1] }\n' });
    expect(() => readSiteFile(dir)).toThrow(`${join(dir, 'site.yaml')}: minSearchZom: unknown key; presets.map.wide.center: must NOT have fewer than 2 items`);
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
