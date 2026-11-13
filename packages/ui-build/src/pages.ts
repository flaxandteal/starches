import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { brand } from '@starches/contracts';
import { loadSiteFile } from '@starches/contracts/node';
import { parse } from '@starches/templates';
import { build, type BuildOptions, type Metafile, type Plugin } from 'esbuild';
import { componentModules } from './resolve-overrides.js';

/** Each page type: its entries, each a package door (`search/map-page`) or a file stem under `assets/`, and the components its template places; every page also loads `chrome`. */
export const pages: Record<string, { entries: string[]; components: string[] }> = {
  map: { entries: ['search/map-page'], components: ['map', 'map-features', 'result-card', 'result-list', 'map-popup'] },
  asset: { entries: ['record/record-page'], components: ['asset-page', 'record-tabs', 'search-trail', 'result-pager', 'image-gallery', 'relations', 'pdf-export'] },
  'asset-list': { entries: ['asset-list', 'search/search'], components: [] },
  'graph-detail': { entries: ['graph-detail'], components: [] },
  chrome: { entries: [], components: ['skip-link', 'site-header', 'breadcrumbs', 'page-header', 'site-footer'] },
};

export interface PageScripts {
  /** Classic scripts, which must run before the module. */
  classic: string[];
  /** The page bundle. */
  module: string;
  /** Every file the page loads: its scripts and the chunks they import. */
  files: string[];
}

/** What the site adds to its pages: `site.ts`, the map plugins, and page-template support for its own components. */
export interface SiteCode {
  sitePath?: string;
  pluginImports: string[];
  pageComponents?: string;
  /** The module whose `normaliseConfig` the pages run on their config block. */
  configNormaliser: string;
}

type Json = Record<string, any>;

const isArcgis = (entry: unknown) => (entry as Json | null)?.config?.type === 'arcgis-vector';

// The page templates that turn the record map on, each as `file:line`.
function templatesWithMap(siteDir: string, config: Json): string[] {
  const dir = join(siteDir, config.pages ?? join(brand.projectFolder, 'pages'));
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.md') || file.endsWith('.search.md')) continue;
    const source = readFileSync(join(dir, file), 'utf8');
    if (!parse(source).page.frontmatter.map) continue;
    const line = source.split('\n').findIndex((text) => text.startsWith('map:')) + 1;
    found.push(`${join(dir, file)}:${line}`);
  }
  return found;
}

/** Whether the asset page bundles the record map: some page template turns it on and the map package is installed; without the package, warns once per such template. */
export function placesRecordMap(siteDir: string, config: Json, mapInstalled: boolean): boolean {
  const templates = templatesWithMap(siteDir, config);
  if (mapInstalled) return templates.length > 0;
  for (const at of templates) console.warn(`${at}: map: true, but ${brand.npmScope}/map is not installed, so the record page shows no map`);
  return false;
}

/** The add-ons that need a site-provided library, the relations engine or search, each written only when the site's config turns it on or the site installs the package. */
function addOns(config: Json, packagesDir: string): Record<string, string> {
  const core = JSON.stringify(`${brand.npmScope}/core`);
  const map = JSON.stringify(`${brand.npmScope}/map`);
  const found: Record<string, string> = {};
  if (!config.map?.features || 'draw' in config.map.features) {
    found.draw = [
      `import { siteInstance } from ${core};`,
      `import { mapRegistry } from ${map};`,
      `import { drawFeature } from ${JSON.stringify(`${brand.npmScope}/map/draw`)};`,
      `mapRegistry(siteInstance()).extend('map-feature', drawFeature);`,
    ].join('\n');
  }
  const basemapLists = [config.map?.basemaps, ...Object.values(config.map?.presets ?? {}).map((preset) => (preset as Json).basemaps)];
  if (basemapLists.some((list) => Array.isArray(list) && list.some(isArcgis))) {
    found.arcgis = [
      `import { siteInstance } from ${core};`,
      `import { registerArcgisBasemaps } from ${JSON.stringify(`${brand.npmScope}/map/arcgis`)};`,
      `registerArcgisBasemaps(siteInstance());`,
    ].join('\n');
  }
  // A record page reaches its search only through what this provides, so a site without Pagefind has no prev/next.
  if (existsSync(join(packagesDir, 'pagefind'))) {
    found['search-navigation'] = [
      `import { siteInstance } from ${core};`,
      `import { createPagefindResolver } from ${JSON.stringify(`${brand.npmScope}/pagefind`)};`,
      `import { cards, getSearchParams, makeSearchQuery, getAssetUrlWithContext, writeLastViewed } from ${JSON.stringify(`${brand.npmScope}/pagefind/page`)};`,
      `siteInstance().provide('navigation:pagefind', createPagefindResolver(cards));`,
      `siteInstance().provide('searchContext', { getSearchParams, makeSearchQuery, getAssetUrlWithContext, writeLastViewed });`,
    ].join('\n');
  }
  if (config.relations) found.relations = `import ${JSON.stringify(join(packagesDir, '..', 'assets', 'relations-entry.ts'))};`;
  return found;
}

// Serves the generated entries, so they can share chunks in one build where stdin allows only one entry.
export function generatedEntries(contents: Record<string, string>, resolveDir: string): Plugin {
  return {
    name: 'generated-entries',
    setup(build) {
      build.onResolve({ filter: /^entry:/ }, (args) => ({ path: args.path.slice('entry:'.length), namespace: 'entry' }));
      build.onLoad({ filter: /.*/, namespace: 'entry' }, (args) => ({ contents: contents[args.path], resolveDir, loader: 'js' }));
    },
  };
}

// The written files an output loads, itself first, following static and dynamic imports alike.
function filesOf(metafile: Metafile, output: string): string[] {
  const seen = [output];
  for (const file of seen) {
    for (const { path } of metafile.outputs[file].imports) {
      if (path in metafile.outputs && !seen.includes(path)) seen.push(path);
    }
  }
  return seen;
}

// Imported after the components, and dynamically so a plugin that throws as it loads leaves the map working.
export const pluginImport = (path: string, plugin: string) => `import(${JSON.stringify(path)}).catch((error) => console.warn(${JSON.stringify(`map plugin ${plugin} failed to load:`)}, error));`;

// With a site.ts the entry loads it first and awaits it, so what it provides is in place before the components start; a throw is emitted as `error`.
export function siteEntry(sitePath: string, componentPaths: string[]): string {
  return [
    `import { siteInstance } from ${JSON.stringify(`${brand.npmScope}/core`)};`,
    `try { await import(${JSON.stringify(sitePath)}); } catch (error) { siteInstance().emit('error', error instanceof Error ? error : new Error(String(error))); }`,
    ...componentPaths.map((path) => `await import(${JSON.stringify(path)});`),
  ].join('\n');
}

/** Bundles one ES module per page type, with the components its template places, the config-gated add-ons and the site's own code, sharing chunks between them; plus the two classic scripts. `scripts` is each entry's written file, by name. */
export async function buildPages(siteDir: string, outDir: string, packagesDir: string, shared: BuildOptions, site: SiteCode): Promise<{ pages: Record<string, PageScripts>; scripts: Record<string, string> }> {
  const assetsDir = join(packagesDir, '..', 'assets');
  const config: Json = loadSiteFile(siteDir).config;
  const extras = addOns(config, packagesDir);
  const pageAddOns: Record<string, string[]> = { map: ['draw', 'arcgis'], asset: ['relations', 'search-navigation'], 'graph-detail': ['relations'] };
  const installed = (name: string) => existsSync(join(packagesDir, name));
  const recordMap = placesRecordMap(siteDir, config, installed('map'));
  // A site builds the pages whose packages it installed; the `assets/` entries exist only in this repository.
  const available = (entry: string) => (entry.includes('/') ? installed(entry.split('/')[0]) : existsSync(join(assetsDir, `${entry}.ts`)));
  const built = Object.entries(pages).filter(([, { entries }]) => entries.every(available));
  const scope = (path: string) => JSON.stringify(`${brand.npmScope}/${path}`);
  const contents: Record<string, string> = {
    ...extras,
    config: [
      `import { normaliseConfig } from ${JSON.stringify(site.configNormaliser)};`,
      `import { startConfig } from ${scope('core/page')};`,
      'startConfig(normaliseConfig);',
    ].join('\n'),
    'csp-actions': `import ${scope('core/csp-actions')};`,
    'pagefind-wasm-fallback': `import ${scope('pagefind/wasm-fallback')};`,
  };
  for (const [page, { entries, components }] of built) {
    const modules: string[] = [];
    const placed = page === 'asset' && recordMap ? [...components, 'record-map'] : components;
    for (const name of placed) {
      if (name === 'relations' && !extras.relations) continue;
      modules.push(`${brand.npmScope}/${componentModules[name]}`);
    }
    if (site.pageComponents && components.length > 0) modules.push(site.pageComponents);
    const body = modules.map((module) => `import ${JSON.stringify(module)};`);
    if (page === 'map') body.push(...site.pluginImports);
    contents[`${page}-body`] = body.join('\n');
    // Add-ons first, so they register before the map connects. The page code is imported statically, as Hugo's separate scripts were, so it runs before DOMContentLoaded; only the components wait for site.ts.
    const lines = (pageAddOns[page] ?? []).filter((name) => name in extras).map((name) => `import "entry:${name}";`);
    // The chrome reads no config; every other page's code waits on it.
    if (entries.length > 0) lines.push('import "entry:config";');
    // The `assets/` entries move into packages page by page; once they all have, every entry is a door.
    lines.push(...entries.map((entry) => (entry.includes('/') ? `import ${scope(entry)};` : `import ${JSON.stringify(join(assetsDir, `${entry}.ts`))};`)));
    lines.push(site.sitePath ? siteEntry(site.sitePath, [`entry:${page}-body`]) : `import "entry:${page}-body";`);
    contents[page] = lines.join('\n');
  }

  const modules = await build({
    ...shared,
    entryPoints: built.map(([name]) => ({ in: `entry:${name}`, out: `${brand.slug}-${name}` })),
    plugins: [generatedEntries(contents, packagesDir)],
    splitting: true,
    chunkNames: `${brand.slug}-chunk-[hash]`,
    metafile: true,
    outdir: outDir,
  });
  const metafile = modules.metafile!;
  const classicNames = ['csp-actions', 'pagefind-wasm-fallback'];
  const classic = await build({
    ...shared,
    entryPoints: classicNames.filter((name) => name !== 'pagefind-wasm-fallback' || installed('pagefind')).map((name) => ({ in: `entry:${name}`, out: `${brand.slug}-${name}` })),
    plugins: [generatedEntries(contents, packagesDir)],
    format: 'iife',
    target: 'es2020',
    metafile: true,
    outdir: outDir,
  });
  Object.assign(metafile.outputs, classic.metafile!.outputs);

  // The names carry a content hash, so each output is found by the entry it was built from.
  const output = (name: string) => Object.keys(metafile.outputs).find((path) => metafile.outputs[path].entryPoint === `entry:${name}`)!;
  const pageClassic: Record<string, string[]> = { map: classicNames, asset: ['csp-actions'], 'asset-list': classicNames, 'graph-detail': [], chrome: [] };
  const written = (path: string) => join(outDir, basename(path));
  const result: Record<string, PageScripts> = {};
  const scripts: Record<string, string> = {};
  for (const [page] of built) {
    const classic = pageClassic[page];
    const files = new Set([...classic, page].flatMap((name) => filesOf(metafile, output(name))));
    for (const name of [...classic, page]) scripts[name] = written(output(name));
    result[page] = { classic: classic.map((name) => scripts[name]), module: scripts[page], files: [...files].map(written) };
  }
  return { pages: result, scripts };
}
