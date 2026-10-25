import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Ajv, type ValidateFunction } from 'ajv';
import { deserialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { brand } from './brand.js';
import { indexesSchema, manifestSchema, pagefindRecordSchema, spatialSchema } from './generated/schemas.js';
import type { BuildManifest } from './generated/types.js';

export interface Issue {
  file: string;
  message: string;
}

export interface Report {
  errors: Issue[];
  warnings: Issue[];
}

/** Where the builder writes what each indexer produced. */
export const INDEXES_FILE = 'indexes.json';

const FRAGMENT_HEADER = 'pagefind_dcd';
const JSON_LIST_META = ['designations', 'scopes', 'registries'];

/** Where today's builder puts things; used to look for files when a build has no manifest. */
const TODAY: BuildManifest = {
  formatVersion: 1,
  outputs: {
    text: { path: 'pagefind' },
    spatial: { path: 'flatbush.bin', ids: 'flatbush.json' },
    features: { path: 'fgb/global-assets.fgb' },
    registerFeatures: { path: 'fgb/{registry}.fgb', index: 'fgb/index.json' },
    records: { path: 'definitions/business_data/{slug}.json' },
    recordIndex: { path: 'definitions/business_data/_{graphid}.json' },
    graphs: { path: 'definitions/graphs/resource_models/{name}.json', index: 'definitions/graphs/_all.json' },
    reference: { path: 'definitions/reference_data/collections/{id}.json' },
    filterLabels: { path: 'pagefind/filter-labels.json' },
  },
};

const ajv = new Ajv({ allErrors: true, strictTuples: false });
ajv.addSchema(manifestSchema);
ajv.addSchema(indexesSchema);
ajv.addSchema(pagefindRecordSchema);
ajv.addSchema(spatialSchema);

function validator(schema: { $id: string }, def?: string): ValidateFunction {
  return ajv.getSchema(def ? `${schema.$id}#/$defs/${def}` : schema.$id)!;
}

const checkManifest = validator(manifestSchema);
const checkIndexes = validator(indexesSchema);
const checkFilters = validator(pagefindRecordSchema, 'filters');
const checkMeta = validator(pagefindRecordSchema, 'meta');
const checkFlatbushIds = validator(spatialSchema, 'flatbushIds');
const checkRegisterIndex = validator(spatialSchema, 'registerIndex');
const checkFeatureProperties = validator(spatialSchema, 'globalFeatureProperties');

function problems(check: ValidateFunction, value: unknown): string | undefined {
  return check(value) ? undefined : ajv.errorsText(check.errors, { dataVar: 'value' });
}

function isStringArray(text: string): boolean {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) && value.every((v) => typeof v === 'string');
  } catch {
    return false;
  }
}

function isLngLat(text: string): boolean {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) && value.length === 2 && value.every((v) => Number.isFinite(v));
  } catch {
    return false;
  }
}

function isJsonObjectOrArray(text: string): boolean {
  try {
    return typeof JSON.parse(text) === 'object';
  } catch {
    return false;
  }
}

/** Checks a parsed manifest against its schema, the version, and the register order. */
export function validateManifest(obj: unknown): Report {
  const file = brand.manifestFile;
  const report: Report = { errors: [], warnings: [] };
  const version = (obj as { formatVersion?: unknown } | null)?.formatVersion;
  if (typeof version === 'number' && Math.trunc(version) !== 1) {
    report.errors.push({ file, message: `formatVersion ${version} is not supported (this reader handles 1)` });
    return report;
  }
  const message = problems(checkManifest, obj);
  if (message) {
    report.errors.push({ file, message });
    return report;
  }
  const slugs = ((obj as BuildManifest).registers ?? []).map((r) => r.slug);
  for (let i = 1; i < slugs.length; i++) {
    if (slugs[i] === slugs[i - 1]) {
      report.errors.push({ file, message: `register "${slugs[i]}" is listed twice` });
    } else if (slugs[i] < slugs[i - 1]) {
      report.errors.push({ file, message: `registers are not sorted by slug ("${slugs[i - 1]}" before "${slugs[i]}")` });
    }
  }
  return report;
}

/** Checks a parsed indexes.json against its schema and that every file it lists exists. */
export function validateIndexes(dir: string, obj: unknown): Report {
  const report: Report = { errors: [], warnings: [] };
  const message = problems(checkIndexes, obj);
  if (message) {
    report.errors.push({ file: INDEXES_FILE, message });
    return report;
  }
  for (const [name, { files }] of Object.entries(obj as Record<string, { files: Record<string, string> }>)) {
    for (const [role, path] of Object.entries(files)) {
      if (!path.includes('{') && !existsSync(join(dir, path))) {
        report.errors.push({ file: path, message: `listed by indexer ${name} as ${role} but missing on disk` });
      }
    }
  }
  return report;
}

function readJson(dir: string, file: string, report: Report): unknown {
  try {
    return JSON.parse(readFileSync(join(dir, file), 'utf8'));
  } catch (err) {
    report.errors.push({ file, message: `cannot read as JSON: ${(err as Error).message}` });
    return undefined;
  }
}

function manifestPaths(manifest: BuildManifest): string[] {
  const paths: string[] = [];
  for (const output of Object.values(manifest.outputs)) {
    for (const path of [output.path, (output as { ids?: string }).ids, (output as { index?: string }).index]) {
      if (path) paths.push(path);
    }
  }
  return paths;
}

function checkFragment(file: string, bytes: Buffer, report: Report) {
  const text = gunzipSync(bytes).toString('utf8');
  if (!text.startsWith(FRAGMENT_HEADER)) {
    report.errors.push({ file, message: 'not a Pagefind fragment (missing header)' });
    return;
  }
  const record = JSON.parse(text.slice(FRAGMENT_HEADER.length));
  const { meta, filters } = record;
  const found = [problems(checkFilters, filters), problems(checkMeta, meta)];
  for (const message of found) {
    if (message) report.errors.push({ file, message });
  }
  if (typeof meta !== 'object' || meta === null) return;
  for (const key of JSON_LIST_META) {
    if (typeof meta[key] === 'string' && !isStringArray(meta[key])) {
      report.errors.push({ file, message: `meta.${key} is not a JSON array of strings` });
    }
  }
  if (typeof meta.location === 'string' && !isLngLat(meta.location)) {
    report.errors.push({ file, message: 'meta.location is not a [lng,lat] pair' });
  }
  if (typeof meta.geometry === 'string' && !isJsonObjectOrArray(meta.geometry)) {
    report.errors.push({ file, message: 'meta.geometry is not JSON' });
  }
  if (!meta.resourceinstanceid) {
    report.warnings.push({ file, message: 'record has no resourceinstanceid' });
  }
}

function checkFragments(dir: string, textPath: string, report: Report) {
  const fragments = join(textPath, 'fragment');
  if (!existsSync(join(dir, fragments))) return;
  for (const name of readdirSync(join(dir, fragments)).filter((n) => n.endsWith('.pf_fragment')).sort()) {
    const file = join(fragments, name);
    try {
      checkFragment(file, readFileSync(join(dir, file)), report);
    } catch (err) {
      report.errors.push({ file, message: `cannot read fragment: ${(err as Error).message}` });
    }
  }
}

async function checkFeatures(dir: string, file: string, report: Report) {
  if (!existsSync(join(dir, file))) return;
  let count = 0;
  let failures = 0;
  let fat = false;
  let firstFailure = '';
  try {
    for await (const feature of deserialize(new Uint8Array(readFileSync(join(dir, file))))) {
      const properties = feature.properties ?? {};
      if (count === 0) fat = ['content', 'meta', 'filters'].some((k) => k in properties);
      const message = problems(checkFeatureProperties, properties);
      if (message) {
        failures++;
        firstFailure ||= `feature ${count}: ${message}`;
      }
      count++;
    }
  } catch (err) {
    report.errors.push({ file, message: `cannot read as FlatGeobuf: ${(err as Error).message}` });
    return;
  }
  if (failures) {
    report.errors.push({ file, message: `${firstFailure}${failures > 1 ? ` (and ${failures - 1} more features)` : ''}` });
  }
  if (fat) {
    report.warnings.push({ file, message: 'features carry content, meta or filters; the target is the id plus style properties' });
  }
}

function fragmentHashes(dir: string, textPath: string): string[] {
  const fragments = join(dir, textPath, 'fragment');
  if (!existsSync(fragments)) return [];
  return readdirSync(fragments).filter((n) => n.endsWith('.pf_fragment')).map((n) => n.slice(0, -'.pf_fragment'.length));
}

/** Checks that every Pagefind hash has a card, and for a sharded store that the index and shards agree. */
function checkCardStore(dir: string, manifest: BuildManifest, report: Report) {
  const cards = manifest.outputs.cards;
  if (!cards) return;
  const store: Record<string, unknown> = {};
  if (cards.store === 'single') {
    Object.assign(store, readJson(dir, cards.path, report));
  } else if (cards.index) {
    const index = readJson(dir, cards.index, report) as Record<string, number> | undefined;
    for (const shard of new Set(Object.values(index ?? {}))) {
      const file = cards.path.replace('{shard}', String(shard));
      if (!existsSync(join(dir, file))) {
        report.errors.push({ file, message: 'listed by the card index but missing on disk' });
      } else {
        Object.assign(store, readJson(dir, file, report));
      }
    }
    for (const hash of Object.keys(index ?? {})) {
      if (!(hash in store)) report.errors.push({ file: cards.index, message: `hash ${hash} is not in its shard` });
    }
  } else {
    report.errors.push({ file: brand.manifestFile, message: 'a sharded card store needs an index' });
  }
  for (const hash of fragmentHashes(dir, manifest.outputs.text.path)) {
    if (!(hash in store)) report.errors.push({ file: cards.path, message: `Pagefind hash ${hash} has no card` });
  }
}

/** Checks a build directory against the manifest (or today's layout without one); returns errors and warnings, each naming a file. */
export async function validateOutputs(dir: string): Promise<Report> {
  const report: Report = { errors: [], warnings: [] };
  const manifestFile = brand.manifestFile;
  let manifest: BuildManifest | undefined;

  if (existsSync(join(dir, manifestFile))) {
    const parsed = readJson(dir, manifestFile, report);
    const result = validateManifest(parsed);
    report.errors.push(...result.errors);
    if (result.errors.length === 0) manifest = parsed as BuildManifest;
  } else {
    report.errors.push({ file: manifestFile, message: 'manifest is missing; checked today\'s default layout instead' });
  }
  const outputs = (manifest ?? TODAY).outputs;

  if (existsSync(join(dir, INDEXES_FILE))) {
    const result = validateIndexes(dir, readJson(dir, INDEXES_FILE, report));
    report.errors.push(...result.errors);
  }

  if (manifest) {
    for (const path of manifestPaths(manifest)) {
      if (!path.includes('{') && !existsSync(join(dir, path))) {
        report.errors.push({ file: path, message: 'listed in the manifest but missing on disk' });
      }
    }
  }

  const planPath = manifest?.outputs.pagePlans?.path;
  for (const [graphId, model] of Object.entries(manifest?.models ?? {})) {
    if (!model?.pagePlan) continue;
    const file = planPath?.replace('{graphid}', graphId);
    if (!file) {
      report.errors.push({ file: brand.manifestFile, message: `model ${graphId} has a pagePlan but outputs.pagePlans is missing` });
    } else if (!existsSync(join(dir, file))) {
      report.errors.push({ file, message: `model ${graphId} has a pagePlan but the file is missing on disk` });
    }
  }

  checkFragments(dir, outputs.text.path, report);
  if (manifest) checkCardStore(dir, manifest, report);

  const flatbushFile = outputs.spatial?.ids;
  let flatbush: unknown;
  if (flatbushFile && existsSync(join(dir, flatbushFile))) {
    flatbush = readJson(dir, flatbushFile, report);
    const message = flatbush === undefined ? undefined : problems(checkFlatbushIds, flatbush);
    if (message) {
      report.errors.push({ file: flatbushFile, message });
      flatbush = undefined;
    }
  }

  const indexFile = outputs.registerFeatures?.index;
  if (indexFile && existsSync(join(dir, indexFile))) {
    const index = readJson(dir, indexFile, report);
    const message = index === undefined ? undefined : problems(checkRegisterIndex, index);
    if (message) {
      report.errors.push({ file: indexFile, message });
    } else if (index && manifest?.registers) {
      const known = new Set(manifest.registers.map((r) => r.slug));
      for (const key of Object.keys(index)) {
        if (!known.has(key)) report.errors.push({ file: indexFile, message: `"${key}" is not in the manifest's registers` });
      }
    }
  }

  if (outputs.features) await checkFeatures(dir, outputs.features.path, report);

  return report;
}
