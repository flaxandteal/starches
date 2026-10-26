import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Ajv } from 'ajv';
import { parse } from 'yaml';
import { brand } from './brand.js';
import { siteSchema } from './generated/site-schema.js';

type Json = Record<string, any>;

export const SITE_FILE = 'site.yaml';

/** Set by a process that has printed the legacy warnings, so the builder steps it starts do not print them again. */
export const LEGACY_WARNED_ENV = `${brand.slug.toUpperCase()}_LEGACY_WARNED`;

export interface SiteFile {
  /** site.yaml laid over whatever the legacy files still hold, in site.yaml's shape. */
  config: Json;
  /** Every config file read; empty when the site has none. */
  files: string[];
  /** One line per key still read from a legacy file, naming its home in site.yaml. */
  warnings: string[];
}

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

// The second argument wins where both set a key.
function merge(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(over)) {
    out[key] = isObject(out[key]) && isObject(value) ? merge(out[key], value) : value;
  }
  return out;
}

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

let validator: ReturnType<Ajv['compile']> | undefined;

function validate(file: string, config: unknown): void {
  validator ??= new Ajv({ allErrors: true, allowUnionTypes: true, strict: false }).compile(siteSchema);
  if (validator(config)) return;
  const errors = (validator.errors ?? []).map((error) => {
    const at = error.instancePath.slice(1).replaceAll('/', '.');
    const extra = error.params?.additionalProperty;
    return extra ? `${at ? `${at}.` : ''}${extra}: unknown key` : `${at || '(top level)'}: ${error.message}`;
  });
  throw new Error(`${file}: ${errors.join('; ')}`);
}

/** Reads `site.yaml` over the legacy prebuild JSON files, `site.json` and `theme/tokens.json`; throws if site.yaml breaks its schema. */
export function readSiteFile(siteDir: string): SiteFile {
  let config: Json = {};
  const files: string[] = [];
  const warnings: string[] = [];
  const legacy = (name: string, keys: Json) => {
    files.push(join(siteDir, name));
    for (const key of Object.keys(keys)) warnings.push(`${name}: deprecated, move ${key} to ${SITE_FILE}`);
    config = merge(config, keys);
  };

  const prebuild = join('prebuild', 'prebuild.json');
  if (existsSync(join(siteDir, prebuild))) legacy(prebuild, readJson(join(siteDir, prebuild)));
  const graphs = join('prebuild', 'graphs.json');
  if (existsSync(join(siteDir, graphs))) legacy(graphs, { models: readJson(join(siteDir, graphs)).models ?? {} });
  const siteJson = join(brand.projectFolder, 'site.json');
  if (existsSync(join(siteDir, siteJson))) legacy(siteJson, readJson(join(siteDir, siteJson)));
  const tokens = join(brand.projectFolder, 'theme', 'tokens.json');
  if (existsSync(join(siteDir, tokens))) legacy(tokens, { tokens: readJson(join(siteDir, tokens)) });

  const siteFile = join(siteDir, SITE_FILE);
  if (existsSync(siteFile)) {
    const parsed = parse(readFileSync(siteFile, 'utf8')) ?? {};
    validate(siteFile, parsed);
    config = merge(config, parsed);
    files.push(siteFile);
  }

  if (config.permissions === undefined) {
    const permissions = join('prebuild', 'permissions.json');
    if (config.permissionsFile !== undefined) config.permissions = readJson(join(siteDir, config.permissionsFile));
    else if (existsSync(join(siteDir, permissions))) legacy(permissions, { permissions: readJson(join(siteDir, permissions)) });
  }
  return { config, files, warnings };
}

const warned = new Set<string>();

/** `readSiteFile`, printing its warnings the first time a process reads the site, unless a parent process already has. */
export function loadSiteFile(siteDir = '.', warn: (message: string) => void = console.warn): SiteFile {
  const site = readSiteFile(siteDir);
  const key = resolve(siteDir);
  if (!warned.has(key) && !process.env[LEGACY_WARNED_ENV]) {
    for (const warning of site.warnings) warn(warning);
  }
  warned.add(key);
  return site;
}
