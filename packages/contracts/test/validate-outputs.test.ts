import { build as bundle } from 'esbuild';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { serialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { afterEach, describe, expect, it } from 'vitest';
import { brand } from '../src/brand.js';
import { validateOutputs } from '../src/validate-outputs.js';

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fragment(meta: Record<string, string>, filters: Record<string, string[]> = { tags: [], designations: [] }) {
  const record = { url: '/asset/?slug=x', content: 'text', filters, meta };
  return gzipSync('pagefind_dcd' + JSON.stringify(record));
}

const goodMeta = {
  resourceinstanceid: '30040168-1b6d-5243-9070-baeea80dd085',
  graphid: 'g1',
  title: 'A title',
  slug: 'a-title',
  designations: '[]',
  scopes: '[]',
  registries: '["a"]',
  location: '[152.4,-26.6]',
  geometry: '{"type":"FeatureCollection","features":[]}',
};

const manifest = {
  formatVersion: 1,
  outputs: {
    text: { path: 'pagefind' },
    ids: { path: 'ids.json' },
    spatial: { path: 'flatbush.bin', ids: 'flatbush.json' },
    features: { path: 'fgb/global-assets.fgb' },
    registerFeatures: { path: 'fgb/{registry}.fgb', index: 'fgb/index.json' },
    records: { path: 'definitions/business_data/{slug}.json' },
    graphs: { path: 'definitions/graphs/resource_models/{name}.json', index: 'definitions/graphs/_all.json' },
    filterLabels: { path: 'pagefind/filter-labels.json' },
  },
  registers: [{ slug: 'a' }, { slug: 'b' }],
};

function feature(id: string) {
  const properties = { url: '/asset/?slug=x', content: 'text', language: 'en', regcode: 1, filters: { tags: ['a'] }, meta: { slug: 'x' } };
  return { id, type: 'Feature', properties, geometry: { type: 'Point', coordinates: [152.4, -26.6] } };
}

function write(dir: string, file: string, content: string | Uint8Array) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

/** A build directory in today's layout; `tweak` runs after the good files are written. */
function build(tweak?: (dir: string) => void): string {
  const dir = mkdtempSync(join(tmpdir(), 'contracts-outputs-'));
  dirs.push(dir);
  write(dir, brand.manifestFile, JSON.stringify(manifest));
  write(dir, 'pagefind/fragment/en_aaa.pf_fragment', fragment(goodMeta));
  const { resourceinstanceid, ...withoutId } = goodMeta;
  void resourceinstanceid;
  write(dir, 'pagefind/fragment/en_bbb.pf_fragment', fragment(withoutId));
  write(dir, 'pagefind/filter-labels.json', '{}');
  write(dir, 'flatbush.bin', new Uint8Array([1, 2, 3]));
  write(dir, 'flatbush.json', JSON.stringify([['aaa', 1], ['bbb', 2]]));
  write(dir, 'ids.json', JSON.stringify([['aaa', goodMeta.resourceinstanceid, 'a-title', 1], ['bbb', null, 'b-title', 2], ['ccc', null, 'c-title', 0]]));
  write(dir, 'fgb/index.json', JSON.stringify({ a: 1, b: 2 }));
  write(dir, 'fgb/global-assets.fgb', serialize({ type: 'FeatureCollection', features: [feature('aaa'), feature('bbb')] } as never));
  write(dir, 'definitions/graphs/_all.json', '{}');
  tweak?.(dir);
  return dir;
}

function fragmentWith(dir: string, meta: Record<string, string>) {
  write(dir, 'pagefind/fragment/en_aaa.pf_fragment', fragment(meta));
}

async function errorFiles(dir: string) {
  return (await validateOutputs(dir)).errors.map((e) => e.file);
}

describe('indexes.json', () => {
  const good = { pagefind: { files: { text: 'pagefind' }, client: {} } };

  it('accepts files that exist', async () => {
    const dir = build((d) => write(d, 'indexes.json', JSON.stringify(good)));
    expect((await validateOutputs(dir)).errors).toEqual([]);
  });

  it('rejects an entry without client', async () => {
    const dir = build((d) => write(d, 'indexes.json', JSON.stringify({ pagefind: { files: {} } })));
    expect(await errorFiles(dir)).toEqual(['indexes.json']);
  });

  it('names the indexer whose file is missing', async () => {
    const dir = build((d) => write(d, 'indexes.json', JSON.stringify({ spatial: { files: { features: 'nope.fgb' }, client: {} } })));
    expect((await validateOutputs(dir)).errors).toEqual([
      { file: 'nope.fgb', message: 'listed by indexer spatial as features but missing on disk' },
    ]);
  });
});

describe('validateOutputs', () => {
  it("accepts today's output layout with ids.json", async () => {
    expect((await validateOutputs(build())).errors).toEqual([]);
  });

  it('warns when ids.json is missing from the manifest and disk', async () => {
    const noIds = { ...manifest, outputs: { ...manifest.outputs, ids: undefined } };
    const dir = build((d) => {
      rmSync(join(d, 'ids.json'));
      write(d, brand.manifestFile, JSON.stringify(noIds));
    });
    const { errors, warnings } = await validateOutputs(dir);
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.file)).toContain('ids.json');
  });

  it('rejects an ids.json entry with a numeric id', async () => {
    const dir = build((d) => write(d, 'ids.json', JSON.stringify([['aaa', 7, 'a-title', 1], ['bbb', null, 'b-title', 2]])));
    expect(await errorFiles(dir)).toEqual(['ids.json']);
  });

  it('reports an ids.json hash missing from flatbush.json', async () => {
    const dir = build((d) => write(d, 'ids.json', JSON.stringify([['aaa', null, 'a-title', 1], ['zzz', null, 'z-title', 2], ['bbb', null, 'b-title', 2]])));
    const { errors } = await validateOutputs(dir);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toEqual({ file: 'ids.json', message: 'entry 1 has hash zzz, which flatbush.json lacks' });
  });

  it('does not compare ids.json with a flatbush.json keyed on record ids', async () => {
    const recordManifest = { ...manifest, outputs: { ...manifest.outputs, spatial: { ...manifest.outputs.spatial, key: 'record' } } };
    const dir = build((d) => {
      write(d, brand.manifestFile, JSON.stringify(recordManifest));
      write(d, 'flatbush.json', JSON.stringify([['11111111-aaaa', 1], ['22222222-bbbb', 2]]));
    });
    expect((await validateOutputs(dir)).errors).toEqual([]);
  });

  it('rejects an unknown spatial key', async () => {
    const bad = { ...manifest, outputs: { ...manifest.outputs, spatial: { ...manifest.outputs.spatial, key: 'slug' } } };
    const dir = build((d) => write(d, brand.manifestFile, JSON.stringify(bad)));
    expect(await errorFiles(dir)).toEqual([brand.manifestFile]);
  });

  it('reports ids.json out of flatbush order', async () => {
    const dir = build((d) => write(d, 'ids.json', JSON.stringify([['bbb', null, 'b-title', 2], ['aaa', null, 'a-title', 1]])));
    const { errors } = await validateOutputs(dir);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('not flatbush.json item 0');
  });

  it("reports today's known gaps as warnings", async () => {
    const { errors, warnings } = await validateOutputs(build());
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.file).sort()).toEqual([
      'fgb/global-assets.fgb',
      'pagefind/fragment/en_bbb.pf_fragment',
    ]);
    expect(warnings.find((w) => w.file.endsWith('en_bbb.pf_fragment'))?.message).toContain('resourceinstanceid');
  });

  it('accepts a bare coordinate array in meta.geometry', async () => {
    const dir = build((d) => fragmentWith(d, { ...goodMeta, geometry: '[[152.4,-26.6],[152.5,-26.7]]' }));
    expect((await validateOutputs(dir)).errors).toEqual([]);
  });

  it('rejects meta.geometry that is not JSON', async () => {
    const dir = build((d) => fragmentWith(d, { ...goodMeta, geometry: 'not json' }));
    expect(await errorFiles(dir)).toEqual(['pagefind/fragment/en_aaa.pf_fragment']);
  });

  it('errors when there is no manifest', async () => {
    const dir = build((d) => rmSync(join(d, brand.manifestFile)));
    expect(await errorFiles(dir)).toEqual([brand.manifestFile]);
  });

  it('errors on formatVersion 2', async () => {
    const dir = build((d) => write(d, brand.manifestFile, JSON.stringify({ ...manifest, formatVersion: 2 })));
    const { errors } = await validateOutputs(dir);
    expect(errors).toHaveLength(1);
    expect(errors[0].file).toBe(brand.manifestFile);
    expect(errors[0].message).toContain('formatVersion 2');
  });

  it('errors on unsorted registers', async () => {
    const registers = [{ slug: 'b' }, { slug: 'a' }];
    const dir = build((d) => write(d, brand.manifestFile, JSON.stringify({ ...manifest, registers })));
    const { errors } = await validateOutputs(dir);
    expect(errors.map((e) => e.file)).toEqual([brand.manifestFile]);
    expect(errors[0].message).toContain('not sorted');
  });

  it('errors on duplicate registers', async () => {
    const registers = [{ slug: 'a' }, { slug: 'a' }];
    const dir = build((d) => write(d, brand.manifestFile, JSON.stringify({ ...manifest, registers })));
    const { errors } = await validateOutputs(dir);
    expect(errors[0].message).toContain('twice');
  });

  it('errors when meta.designations is not a JSON list', async () => {
    const dir = build((d) => fragmentWith(d, { ...goodMeta, designations: 'Heritage' }));
    const { errors } = await validateOutputs(dir);
    expect(errors).toEqual([{ file: 'pagefind/fragment/en_aaa.pf_fragment', message: 'meta.designations is not a JSON array of strings' }]);
  });

  it('errors when meta.location is not a pair', async () => {
    const dir = build((d) => fragmentWith(d, { ...goodMeta, location: '[1,2,3]' }));
    expect(await errorFiles(dir)).toEqual(['pagefind/fragment/en_aaa.pf_fragment']);
  });

  it('errors when a fragment fails the meta definition', async () => {
    const { slug, ...withoutSlug } = goodMeta;
    void slug;
    const dir = build((d) => fragmentWith(d, withoutSlug));
    expect(await errorFiles(dir)).toEqual(['pagefind/fragment/en_aaa.pf_fragment']);
  });

  it('errors on a bad flatbush.json entry', async () => {
    const dir = build((d) => write(d, 'flatbush.json', JSON.stringify([['aaa', 'one']])));
    expect(await errorFiles(dir)).toEqual(['flatbush.json']);
  });

  it('accepts three-column flatbush.json rows with a string or null category', async () => {
    const dir = build((d) => write(d, 'flatbush.json', JSON.stringify([['aaa', 1, 'Church'], ['bbb', 2, null]])));
    expect(await errorFiles(dir)).toEqual([]);
  });

  it('errors on a numeric flatbush.json category', async () => {
    const dir = build((d) => write(d, 'flatbush.json', JSON.stringify([['aaa', 1, 5], ['bbb', 2]])));
    expect(await errorFiles(dir)).toEqual(['flatbush.json']);
  });

  it('errors on an fgb/index.json key that is not a register', async () => {
    const dir = build((d) => write(d, 'fgb/index.json', JSON.stringify({ a: 1, zzz: 3 })));
    const { errors } = await validateOutputs(dir);
    expect(errors).toHaveLength(1);
    expect(errors[0].file).toBe('fgb/index.json');
    expect(errors[0].message).toContain('zzz');
  });

  it('errors on bad FlatGeobuf feature properties', async () => {
    const bad = { ...feature('aaa'), properties: { ...feature('aaa').properties, regcode: 'x' } };
    const dir = build((d) => write(d, 'fgb/global-assets.fgb', serialize({ type: 'FeatureCollection', features: [bad] } as never)));
    expect(await errorFiles(dir)).toEqual(['fgb/global-assets.fgb']);
  });

  it('errors when a manifest path is missing on disk', async () => {
    const dir = build((d) => rmSync(join(d, 'pagefind/filter-labels.json')));
    expect(await errorFiles(dir)).toEqual(['pagefind/filter-labels.json']);
  });
});

describe('page plans', () => {
  const withPlans = {
    ...manifest,
    outputs: { ...manifest.outputs, pagePlans: { path: 'page-plans/{graphid}.json', formatVersion: 1 } },
    models: { g1: { name: 'Place', pagePlan: true } },
  };
  const buildWith = (tweak?: (dir: string) => void) =>
    build((d) => {
      write(d, brand.manifestFile, JSON.stringify(withPlans));
      tweak?.(d);
    });

  it('manifest with pagePlans validates', async () => {
    const dir = buildWith((d) => write(d, 'page-plans/g1.json', '{}'));
    expect((await validateOutputs(dir)).errors).toEqual([]);
  });

  it('a model with pagePlan but no file is an error', async () => {
    expect(await errorFiles(buildWith())).toEqual(['page-plans/g1.json']);
  });
});

describe('card schema', () => {
  const withCard = (card: unknown) =>
    build((d) => write(d, brand.manifestFile, JSON.stringify({ ...manifest, models: { g1: { name: 'Place', card } } })));

  it('a manifest with a card validates', async () => {
    const dir = withCard([{ name: 'status', type: 'text', nullable: true }]);
    expect((await validateOutputs(dir)).errors).toEqual([]);
  });

  it('a card field with a bad type is an error', async () => {
    const dir = withCard([{ name: 'status', type: 'number', nullable: true }]);
    expect(await errorFiles(dir)).toEqual([brand.manifestFile]);
  });
});

describe('package entry points', () => {
  it('main entry has no runtime dependencies', async () => {
    const result = await bundle({
      entryPoints: [join(packageRoot, 'src/index.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      write: false,
      metafile: true,
    });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.some((path) => path.endsWith('src/index.ts'))).toBe(true);
    expect(inputs.filter((path) => path.includes('node_modules') || path.includes('validate-outputs'))).toEqual([]);
  }, 30_000);
});
