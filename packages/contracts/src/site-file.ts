import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { Ajv } from 'ajv';
import { parse } from 'yaml';
import { brand } from './brand.js';
import { configShape } from './generated/config-runtime.js';
import { siteSchema } from './generated/site-schema.js';
import { isObject, merge, movedKeys } from './normalise-config.js';

type Json = Record<string, any>;

export const SITE_FILE = 'site.yaml';

/** The folder that holds the same config as `site.yaml`, one file per top-level key. */
export const CONFIG_FOLDER = join(brand.projectFolder, 'config');

/** The folder file that holds the keys that never reach a page and have no file of their own. */
const PREBUILD_FILE = 'prebuild.yaml';

/** The file a site config key path is read from, relative to the site: site.yaml, its file in the config folder, or the legacy prebuild.json. */
export function configFileFor(siteDir: string, keyPath: string): string {
  if (existsSync(join(siteDir, SITE_FILE))) return SITE_FILE;
  if (existsSync(join(siteDir, CONFIG_FOLDER))) {
    const [key, name] = keyPath.split('.');
    if (key === 'graphs' && name) return join(CONFIG_FOLDER, 'graphs', `${name}.yaml`);
    const own = join(CONFIG_FOLDER, `${key}.yaml`);
    return existsSync(join(siteDir, own)) ? own : join(CONFIG_FOLDER, PREBUILD_FILE);
  }
  const legacy = join('prebuild', 'prebuild.json');
  return existsSync(join(siteDir, legacy)) ? legacy : SITE_FILE;
}

/** Set by a process that has printed the legacy warnings, so the builder steps it starts do not print them again. */
export const LEGACY_WARNED_ENV = `${brand.slug.toUpperCase()}_LEGACY_WARNED`;

export interface SiteFile {
  /** site.yaml or the config folder, laid over whatever the legacy files still hold, in site.yaml's shape. */
  config: Json;
  /** Every config file read; empty when the site has none. */
  files: string[];
  /** One line per key still read from a legacy file, naming its home in site.yaml. */
  warnings: string[];
}

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

let validator: ReturnType<Ajv['compile']> | undefined;

function validate(file: string, config: unknown): void {
  validator ??= new Ajv({ allErrors: true, allowUnionTypes: true, strict: false, verbose: true }).compile(siteSchema);
  if (validator(config)) return;
  const errors = (validator.errors ?? []).filter((error) => error.propertyName === undefined).map((error) => {
    const at = error.instancePath.slice(1).replaceAll('/', '.');
    const extra = error.params?.additionalProperty;
    if (extra) return `${at ? `${at}.` : ''}${extra}: unknown key`;
    if (error.keyword === 'propertyNames') return `${at}.${error.params.propertyName}: not allowed; ${error.parentSchema?.description}`;
    return `${at || '(top level)'}: ${error.message}`;
  });
  throw new Error(`${file}: ${errors.join('; ')}`);
}

const readYaml = (file: string) => parse(readFileSync(file, 'utf8')) ?? {};

// Moves the old top-level search and map keys to their homes, unless the home is already set.
function moveOldKeys(name: string, config: Json, warnings: string[]): void {
  for (const [key, parent] of Object.entries(movedKeys)) {
    if (!(key in config)) continue;
    warnings.push(`${name}: ${key}: deprecated, move it to ${parent}.${key}`);
    const home: Json = isObject(config[parent]) ? config[parent] : (config[parent] = {});
    home[key] ??= config[key];
    delete config[key];
  }
}

/** Reads `<projectFolder>/config/`: `<key>.yaml` holds that one key, `prebuild.yaml` any keys that never reach a page, `graphs/<name>.yaml` one entry of graphs. */
function readConfigFolder(folder: string): { config: Json; files: string[] } {
  let config: Json = {};
  const files: string[] = [];
  const setBy = new Map<string, string>();
  const claim = (key: string, file: string) => {
    const other = setBy.get(key);
    if (other !== undefined) throw new Error(`${key} is set in both ${other} and ${file}`);
    setBy.set(key, file);
  };
  const add = (file: string, part: Json) => {
    validate(file, part);
    for (const [key, value] of Object.entries(part)) {
      if (key === 'graphs') for (const name of Object.keys(value ?? {})) claim(`graphs.${name}`, file);
      else claim(key, file);
    }
    config = merge(config, part);
    files.push(file);
  };

  for (const entry of readdirSync(folder).sort()) {
    const file = join(folder, entry);
    if (entry === 'graphs' && statSync(file).isDirectory()) {
      for (const graph of readdirSync(file).sort()) {
        if (graph.endsWith('.yaml')) add(join(file, graph), { graphs: { [basename(graph, '.yaml')]: readYaml(join(file, graph)) } });
      }
      continue;
    }
    if (!entry.endsWith('.yaml')) continue;
    const part = readYaml(file);
    if (!isObject(part)) throw new Error(`${file}: must hold ${basename(entry, '.yaml')}: and its settings`);
    for (const key of Object.keys(part)) {
      if (entry === PREBUILD_FILE) {
        if (Object.hasOwn(configShape, key)) throw new Error(`${file}: ${key} reaches the page, so it goes in ${key}.yaml`);
      } else if (key !== basename(entry, '.yaml')) {
        throw new Error(`${file}: ${key} goes in ${key}.yaml${Object.hasOwn(configShape, key) ? '' : ` or ${PREBUILD_FILE}`}; each file holds only the key it is named after`);
      }
    }
    add(file, part);
  }
  return { config, files };
}

/** Reads `site.yaml` or the config folder over the legacy prebuild JSON files, `site.json` and `theme/tokens.json`; throws if either breaks the site schema, or if a site has both. */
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
  if (existsSync(join(siteDir, tokens))) legacy(tokens, { theme: { tokens: readJson(join(siteDir, tokens)) } });

  const siteFile = join(siteDir, SITE_FILE);
  const folder = join(siteDir, CONFIG_FOLDER);
  if (existsSync(siteFile) && existsSync(folder)) throw new Error(`${siteFile} and ${folder}/ both hold site config; keep one`);
  if (existsSync(siteFile)) {
    const parsed = readYaml(siteFile);
    if (isObject(parsed)) moveOldKeys(SITE_FILE, parsed, warnings);
    validate(siteFile, parsed);
    config = merge(config, parsed);
    files.push(siteFile);
  } else if (existsSync(folder)) {
    const read = readConfigFolder(folder);
    config = merge(config, read.config);
    files.push(...read.files);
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
