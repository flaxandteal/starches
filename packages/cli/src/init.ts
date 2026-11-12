import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { brand } from '@starches/contracts';
import { CONFIG_FOLDER, LEGACY_WARNED_ENV, readSiteFile, SITE_FILE } from '@starches/contracts/node';
import type { Adapter } from './adapter.js';
import { pageSlug, scaffold, scaffoldSearch, type ScaffoldGraph } from '@starches/templates';
import { prefillSiteConfig, writeSiteConfig } from './prefill.js';

/** The builder's bin; the environment variable replaces it so tests can stub it (the real one loads a native module). */
export function builderBin(): string {
  return process.env[`${brand.slug.toUpperCase()}_BUILDER_BIN`] ?? createRequire(import.meta.url).resolve(`${brand.npmScope}/builder`);
}

/** Runs the builder bin with `args` in `siteDir`, where it reads the site config and prebuild/, and throws if it exits non-zero. */
export function runBuilder(args: string[], siteDir: string): void {
  // The CLI has already read the site config and printed its legacy warnings, so the builder does not repeat them.
  const env = { ...process.env, [LEGACY_WARNED_ENV]: '1' };
  const result = spawnSync(process.execPath, [builderBin(), ...args], { cwd: siteDir, stdio: 'inherit', env });
  if (result.status !== 0) throw new Error(`builder ${args[0]} exited with ${result.status ?? result.signal}`);
}

export interface WriteResult {
  created: string[];
  kept: string[];
  notes: string[];
}

/** Writes a file unless one is already there, recording which happened. The other writers (site config, package.json, the Hugo config, links) record theirs in the same result. */
export function writeIfMissing(result: WriteResult, path: string, contents: string): void {
  if (existsSync(path)) {
    result.kept.push(path);
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
  result.created.push(path);
}

export interface SiteGraph {
  slug: string;
  id: string;
  /** The model file name, without .json. */
  file: string;
  graph: ScaffoldGraph & { slug?: string };
}

/** The graphs in `prebuild/graphs/resource_models/`, each with the slug its page file is named by. */
export function siteGraphs(siteDir: string): SiteGraph[] {
  const dir = join(siteDir, 'prebuild', 'graphs', 'resource_models');
  const found: SiteGraph[] = [];
  if (!existsSync(dir)) return found;
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const graph: SiteGraph['graph'] & { graphid: string } = JSON.parse(readFileSync(join(dir, file), 'utf8')).graph[0];
    found.push({ slug: pageSlug(graph), id: graph.graphid, file: basename(file, '.json'), graph });
  }
  return found;
}

export interface InitResult extends WriteResult {
  /** Existing files init changed: package.json and the Hugo config. */
  edited: string[];
}

export interface InitOptions {
  /** Answer yes to every question. */
  yes?: boolean;
  /** Run `npm install` after adding the site libraries; default true. */
  install?: boolean;
  /** A checkout to link into node_modules in place of the npm package. */
  link?: string;
  /** Asks a yes/no question; undefined where nobody can answer (not a terminal). */
  ask?: (question: string) => Promise<boolean>;
}

/** The libraries the frontend imports and the site installs. maplibre-gl is pinned because @esri/maplibre-arcgis would pull 6.x. */
export const SITE_LIBRARIES: Record<string, string> = {
  'maplibre-gl': '~5.24.0',
  '@mapbox/mapbox-gl-draw': '^1.5.1',
  '@esri/maplibre-arcgis': '^1.0.0',
  swiper: '^12.0.3',
  'html-to-pdfmake': '^2.5.32',
};

const MAP_LIBRARIES = ['maplibre-gl', '@mapbox/mapbox-gl-draw', '@esri/maplibre-arcgis'];
// Read beside the source and beside dist/bin.js alike.
const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

/** What a site with this config installs: the CLI, the packages its pages use and the site libraries; the map's only while `indexes.map` is not false. A linked checkout provides the packages. */
export function siteDependencies(config: Record<string, any>, linked = false): Record<string, string> {
  const map = config.indexes?.map !== false;
  const dependencies: Record<string, string> = {};
  if (!linked) {
    const packages = ['cli', 'core', 'components', 'pagefind', 'record', ...(map ? ['map', 'search'] : []), ...(config.relations ? ['ros-madair'] : [])];
    for (const name of packages) dependencies[`${brand.npmScope}/${name}`] = version;
  }
  for (const [name, version] of Object.entries(SITE_LIBRARIES)) {
    if (map || !MAP_LIBRARIES.includes(name)) dependencies[name] = version;
  }
  return dependencies;
}

const README = `Put component overrides here. To ship only some of the default components, list them as components: [result-card] in config/components.yaml; an empty list ships them all. See documentation/docs/howto-customise-a-component.md and howto-write-a-page-template.md.\n`;

const SITE_TS = `// Your own code, bundled into every page before the components start. Use only the public API:
//   siteInstance(), provide, get, on, emit, from '${brand.npmScope}/core'
//   the map registry, from '${brand.npmScope}/map'
// Nothing is registered until you uncomment something. An error thrown here is emitted as an 'error' event and the page keeps working.
import { siteInstance } from '${brand.npmScope}/core';

const site = siteInstance();

// site.on('select', (detail) => console.log('selected', detail));
void site;
`;

const PREBUILD_GITIGNORE = `preindex
business_data
reference_data
graphs
fgb
`;

/** Adds the dependencies the site's package.json lacks, creating it if missing, then installs any not in node_modules. */
function addSiteLibraries(siteDir: string, result: InitResult, install: boolean, wanted: Record<string, string>): void {
  const file = join(siteDir, 'package.json');
  const existed = existsSync(file);
  const pkg = existed
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { name: basename(resolve(siteDir)).toLowerCase().replace(/[^a-z0-9._-]+/g, '-'), private: true };
  pkg.dependencies ??= {};
  const missing = Object.keys(wanted).filter((name) => !pkg.dependencies[name]);
  for (const name of missing) pkg.dependencies[name] = wanted[name];
  if (missing.length > 0) {
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
    (existed ? result.edited : result.created).push(file);
  } else {
    result.kept.push(file);
  }
  if (!install || Object.keys(wanted).every((name) => existsSync(join(siteDir, 'node_modules', name, 'package.json')))) return;
  const npm = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: siteDir, stdio: 'inherit' });
  if (npm.status !== 0) throw new Error(`npm install exited with ${npm.status ?? npm.signal}`);
}

/** Links `checkout` as node_modules/<slug>, and each of its node_modules entries the site lacks, because the Hugo mounts (the Alizarin wasm) read from the site's own node_modules. */
function linkCheckout(siteDir: string, checkout: string, result: InitResult): void {
  const modules = join(siteDir, 'node_modules');
  const self = join(modules, brand.slug);
  if (existsSync(self)) {
    result.kept.push(self);
  } else {
    mkdirSync(modules, { recursive: true });
    symlinkSync(resolve(checkout), self);
    result.created.push(self);
  }
  const from = join(resolve(checkout), 'node_modules');
  let linked = 0;
  // Dot entries (.bin, .package-lock.json) are npm's own; a linked lock file would be written through by the next npm install.
  for (const name of readdirSync(from).filter((entry) => !entry.startsWith('.'))) {
    const names = name.startsWith('@') ? readdirSync(join(from, name)).map((scoped) => `${name}/${scoped}`) : [name];
    for (const rel of names) {
      const target = join(modules, rel);
      if (existsSync(target)) continue;
      mkdirSync(dirname(target), { recursive: true });
      symlinkSync(join(from, rel), target);
      linked += 1;
    }
  }
  if (linked > 0) result.notes.push(`linked ${linked} packages from ${from}`);
}

/** What the person should check after init, in the order worth doing it. */
export function whatToUpdate(siteDir: string): string[] {
  const updates = [
    `permissions in ${join(CONFIG_FOLDER, 'permissions.yaml')}: review which nodegroups are public`,
    `graphs in ${join(CONFIG_FOLDER, 'graphs')}/: check the guessed name and geometry fields`,
    `presets.map.home in ${join(CONFIG_FOLDER, 'presets.yaml')}: check the map centre and zoom`,
  ];
  const statement = join(siteDir, 'content', 'accessibility.md');
  if (existsSync(statement)) updates.push(`${statement}: finish the draft accessibility statement`);
  updates.push(`${CONFIG_FOLDER}/: read the comments for the other settings`);
  return updates;
}

/** Sets up `<projectFolder>/`, the site config and the site libraries without overwriting anything, and says what it created, kept and edited. */
export async function init(siteDir: string, adapter: Adapter, options: InitOptions = {}): Promise<InitResult> {
  const result: InitResult = { created: [], kept: [], edited: [], notes: [] };
  const graphs = siteGraphs(siteDir);
  const root = join(siteDir, brand.projectFolder);
  for (const { slug, graph } of graphs) {
    writeIfMissing(result, join(root, 'pages', `${slug}.md`), scaffold(graph));
    writeIfMissing(result, join(root, 'pages', `${slug}.search.md`), scaffoldSearch(graph));
  }
  writeIfMissing(result, join(root, 'components', 'README.md'), README);
  writeIfMissing(result, join(root, 'site.ts'), SITE_TS);

  const siteFile = join(siteDir, SITE_FILE);
  const folder = join(siteDir, CONFIG_FOLDER);
  const legacy = existsSync(join(siteDir, 'prebuild', 'prebuild.json'));
  if (graphs.length > 0 && !legacy) writeIfMissing(result, join(siteDir, 'prebuild', '.gitignore'), PREBUILD_GITIGNORE);
  if (existsSync(siteFile) || existsSync(folder)) {
    result.kept.push(existsSync(siteFile) ? siteFile : folder);
  } else if (!legacy && graphs.length === 0) {
    result.notes.push(`No graphs in prebuild/graphs/resource_models/, so no ${CONFIG_FOLDER}/ was written; add your Arches export to prebuild/ and run init again.`);
  } else if (!legacy) {
    writeSiteConfig(folder, prefillSiteConfig(siteDir, graphs));
    result.created.push(folder);
  }

  const config = existsSync(siteFile) || existsSync(folder) ? readSiteFile(siteDir).config : {};
  addSiteLibraries(siteDir, result, options.install ?? true, siteDependencies(config, options.link !== undefined));
  if (options.link) linkCheckout(siteDir, options.link, result);
  await adapter.init?.(siteDir, result, options);
  return result;
}
