import { basename, join } from 'node:path';
import { brand } from '@starches/contracts';
import { loadSiteFile } from '@starches/contracts/node';
import { build, type BuildOptions, type Metafile, type Plugin } from 'esbuild';
import { componentModules } from './resolve-overrides.js';

/** Each page type: its entries, each a package door (`search/map-page`) or a file stem under `assets/`, and the components its template places; every page also loads `chrome`. */
export const pages: Record<string, { entries: string[]; components: string[] }> = {
  map: { entries: ['search/map-page'], components: ['map', 'map-features', 'result-card', 'result-list', 'map-popup'] },
  asset: { entries: ['asset'], components: ['asset-page', 'record-tabs', 'search-trail', 'result-pager', 'image-gallery', 'relations', 'pdf-export'] },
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

/** The add-ons that need a site-provided library or the relations engine, each written only when the site's config turns it on. */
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
  const basemapLists = [config.map?.basemaps, ...Object.values(config.presets?.map ?? {}).map((preset) => (preset as Json).basemaps)];
  if (basemapLists.some((list) => Array.isArray(list) && list.some(isArcgis))) {
    found.arcgis = [
      `import { siteInstance } from ${core};`,
      `import { registerArcgisBasemaps } from ${JSON.stringify(`${brand.npmScope}/map/arcgis`)};`,
      `registerArcgisBasemaps(siteInstance());`,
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

/** Bundles one ES module per page type, with the components its template places, the config-gated add-ons and the site's own code, sharing chunks between them; plus the two classic scripts. */
export async function buildPages(siteDir: string, outDir: string, packagesDir: string, shared: BuildOptions, site: SiteCode): Promise<Record<string, PageScripts>> {
  const assetsDir = join(packagesDir, '..', 'assets');
  const config: Json = loadSiteFile(siteDir).config;
  const extras = addOns(config, packagesDir);
  const pageAddOns: Record<string, string[]> = { map: ['draw', 'arcgis'], asset: ['relations'], 'graph-detail': ['relations'] };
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
  for (const [page, { entries, components }] of Object.entries(pages)) {
    const modules: string[] = [];
    for (const name of components) {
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
    entryPoints: Object.keys(pages).map((name) => ({ in: `entry:${name}`, out: `${brand.slug}-${name}` })),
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
    entryPoints: classicNames.map((name) => ({ in: `entry:${name}`, out: `${brand.slug}-${name}` })),
    plugins: [generatedEntries(contents, packagesDir)],
    format: 'iife',
    target: 'es2020',
    metafile: true,
    outdir: outDir,
  });
  Object.assign(metafile.outputs, classic.metafile!.outputs);

  const output = (name: string) => Object.keys(metafile.outputs).find((path) => basename(path) === `${brand.slug}-${name}.js`)!;
  const pageClassic: Record<string, string[]> = { map: classicNames, asset: ['csp-actions'], 'asset-list': classicNames, 'graph-detail': [], chrome: [] };
  const written = (path: string) => join(outDir, basename(path));
  const result: Record<string, PageScripts> = {};
  for (const [page, classic] of Object.entries(pageClassic)) {
    const files = new Set([...classic, page].flatMap((name) => filesOf(metafile, output(name))));
    result[page] = { classic: classic.map((name) => written(output(name))), module: written(output(page)), files: [...files].map(written) };
  }
  return result;
}
