import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script with no types
import { composeConfigSchema, composedText, composeSiteSchema, readFragments, siteText } from '../scripts/compose-config-schema.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const core = { path: 'core.json', json: { title: 'Config', properties: { a: {} } } };

describe('composeConfigSchema', () => {
  it('names both parts when a property is declared twice', () => {
    expect(() => composeConfigSchema([core, { path: 'map.json', json: { properties: { a: {} } } }])).toThrow(
      'a is declared by core.json and map.json',
    );
  });

  it('names both parts when a $defs name is declared twice', () => {
    const withDef = (path: string) => ({ path, json: { $defs: { d: {} } } });
    expect(() => composeConfigSchema([core, withDef('x.json'), withDef('y.json')])).toThrow(
      'd is declared by x.json and y.json',
    );
  });

  it('refuses a top-level keyword on a part other than core', () => {
    expect(() => composeConfigSchema([core, { path: 'x.json', json: { title: 'Other' } }])).toThrow('x.json sets "title"');
  });

  it('writes the committed schema from the real parts', () => {
    const committed = readFileSync(join(here, '../schemas/config.schema.json'), 'utf8');
    expect(composedText()).toBe(committed);
  });

  it('has every top-level property declared by exactly one real part', () => {
    const fragments = readFragments();
    expect(fragments).toHaveLength(5);
    const declared = fragments.flatMap((f: { json: { properties: object } }) => Object.keys(f.json.properties));
    const composed = JSON.parse(readFileSync(join(here, '../schemas/config.schema.json'), 'utf8'));
    expect(declared.length).toBeGreaterThan(0);
    expect(new Set(declared).size).toBe(declared.length);
    expect([...declared].sort()).toEqual(Object.keys(composed.properties).sort());
  });
});

describe('composeSiteSchema', () => {
  const config = { properties: { map: { properties: { basemaps: {} } } }, $defs: { d: {} } };

  it('writes the committed site schema, closed, with the runtime, build and site-only keys', () => {
    const committed = readFileSync(join(here, '../schemas/site.schema.json'), 'utf8');
    expect(siteText()).toBe(committed);
    const site = JSON.parse(committed);
    expect(site.additionalProperties).toBe(false);
    for (const key of ['map', 'theme', 'components', 'sources', 'graphs', 'indexes', 'models', 'permissions', 'pages']) {
      expect(site.properties).toHaveProperty(key);
    }
  });

  it('keeps the build keys of a feature beside its runtime keys in the site schema only', () => {
    const site = JSON.parse(siteText());
    const runtime = JSON.parse(composedText());
    const buildOnly = (key: string) => Object.keys(site.properties[key].properties).filter((name) => !(name in runtime.properties[key].properties));
    expect(buildOnly('map')).toEqual(['presets', 'index']);
    expect(buildOnly('search')).toEqual(['index', 'cards']);
    expect(buildOnly('theme')).toEqual(['tokens']);
    expect(runtime.properties.map.properties).toHaveProperty('minSearchZoom');
  });

  it('names both schemas when a build key clashes with a runtime key', () => {
    expect(() => composeSiteSchema(config, { properties: { map: {} } })).toThrow('map is declared by config.schema.json and prebuild.schema.json');
  });
});
