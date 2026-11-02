import { basename, join } from 'node:path';
import { brand } from '@starches/contracts';
import { loadSiteFile } from '@starches/contracts/site-file';
import { build, type BuildOptions, type Metafile, type Plugin } from 'esbuild';
import { componentModules } from './resolve-overrides.js';

/** Each page type: its entry files under `assets/`, and the components it can use, bundled when the site lists them. */
export const pages: Record<string, { entries: string[]; components: string[] }> = {
  map: { entries: ['map-page'], components: ['map', 'map-features', 'result-card', 'result-list', 'map-popup'] },
  asset: { entries: ['asset'], components: ['asset-page', 'record-tabs', 'search-trail', 'result-pager', 'image-gallery', 'relations', 'pdf-export'] },
  'asset-list': { entries: ['asset-list', 'search'], components: [] },
  'graph-detail': { entries: ['graph-detail'], components: [] },
};

export interface PageScripts {
  /** Classic scripts, which must run before the modules. */
  classic: string[];
  /** Modules in load order: add-ons ahead of the page bundle, so they register before the map connects. */
  modules: string[];
  /** Every file the page loads: its scripts and the chunks they import. */
  files: string[];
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
      `import { drawFeature } from ${JSON.stringify(`${brand.npmScope}/map/draw.js`)};`,
      `mapRegistry(siteInstance()).extend('map-feature', drawFeature);`,
    ].join('\n');
  }
  const basemapLists = [config.map?.basemaps, ...Object.values(config.presets?.map ?? {}).map((preset) => (preset as Json).basemaps)];
  if (basemapLists.some((list) => Array.isArray(list) && list.some(isArcgis))) {
    found.arcgis = [
      `import { siteInstance } from ${core};`,
      `import { registerArcgisBasemaps } from ${JSON.stringify(`${brand.npmScope}/map/basemaps/arcgis.js`)};`,
      `registerArcgisBasemaps(siteInstance());`,
    ].join('\n');
  }
  if (config.relations) found.relations = `import ${JSON.stringify(join(packagesDir, '..', 'assets', 'relations-entry.ts'))};`;
  return found;
}

// Serves the generated entries, so they can share chunks in one build where stdin allows only one entry.
function generatedEntries(contents: Record<string, string>, resolveDir: string, assetsDir: string): Plugin {
  return {
    name: 'generated-entries',
    setup(build) {
      build.onResolve({ filter: /^entry:/ }, (args) => ({ path: args.path.slice('entry:'.length), namespace: 'entry' }));
      build.onLoad({ filter: /.*/, namespace: 'entry' }, (args) => ({ contents: contents[args.path], resolveDir, loader: 'js' }));
      // The root package.json `sideEffects` list would drop these bare imports (the page code itself, the treegrid scripts); Hugo's js.Build never applies it to assets/, so neither do these bundles.
      build.onResolve({ filter: /^[./]/ }, async (args) => {
        if (args.pluginData || (args.namespace !== 'entry' && !args.importer.startsWith(assetsDir))) return undefined;
        const resolved = await build.resolve(args.path, { kind: args.kind, importer: args.importer, resolveDir: args.resolveDir, pluginData: true });
        if (resolved.errors.length > 0) return { errors: resolved.errors };
        return { path: resolved.path, namespace: resolved.namespace, external: resolved.external, sideEffects: true };
      });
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

/** Bundles one ES module per page type, with the listed components it uses, and the config-gated add-ons, sharing chunks between them; plus the two classic scripts. */
export async function buildPages(siteDir: string, outDir: string, components: string[], packagesDir: string, shared: BuildOptions): Promise<Record<string, PageScripts>> {
  const assetsDir = join(packagesDir, '..', 'assets');
  const config: Json = loadSiteFile(siteDir).config;
  const contents: Record<string, string> = {};
  for (const [page, { entries, components: usable }] of Object.entries(pages)) {
    const paths = entries.map((entry) => join(assetsDir, `${entry}.ts`));
    for (const name of usable.filter((name) => components.includes(name))) {
      const [folder, stem] = componentModules[name].split('/');
      paths.push(join(packagesDir, folder, 'src', `${stem}.ts`));
    }
    contents[page] = paths.map((path) => `import ${JSON.stringify(path)};`).join('\n');
  }
  const extras = addOns(config, packagesDir);
  Object.assign(contents, extras);

  const modules = await build({
    ...shared,
    entryPoints: Object.keys(contents).map((name) => ({ in: `entry:${name}`, out: `${brand.slug}-${name}` })),
    plugins: [generatedEntries(contents, packagesDir, assetsDir)],
    splitting: true,
    chunkNames: `${brand.slug}-chunk-[hash]`,
    metafile: true,
    outdir: outDir,
  });
  const metafile = modules.metafile!;
  const classicNames = ['csp-actions', 'pagefind-wasm-fallback'];
  const classic = await build({
    ...shared,
    entryPoints: classicNames.map((name) => ({ in: join(assetsDir, `${name}.ts`), out: `${brand.slug}-${name}` })),
    format: 'iife',
    target: 'es2020',
    metafile: true,
    outdir: outDir,
  });
  Object.assign(metafile.outputs, classic.metafile!.outputs);

  const output = (name: string) => Object.keys(metafile.outputs).find((path) => basename(path) === `${brand.slug}-${name}.js`)!;
  const present = (names: string[]) => names.filter((name) => name in extras);
  const scripts: Record<string, [string[], string[]]> = {
    map: [classicNames, [...present(['draw', 'arcgis']), 'map']],
    asset: [['csp-actions'], [...present(['relations']), 'asset']],
    'asset-list': [classicNames, ['asset-list']],
    'graph-detail': [[], [...present(['relations']), 'graph-detail']],
  };
  const written = (path: string) => join(outDir, basename(path));
  const result: Record<string, PageScripts> = {};
  for (const [page, [classic, modules]] of Object.entries(scripts)) {
    const files = new Set([...classic, ...modules].flatMap((name) => filesOf(metafile, output(name))));
    result[page] = { classic: classic.map((name) => written(output(name))), modules: modules.map((name) => written(output(name))), files: [...files].map(written) };
  }
  return result;
}
