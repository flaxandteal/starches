import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '@starches/contracts';
import { build, type BuildOptions } from 'esbuild';
import { buildPages, generatedEntries, pluginImport, siteEntry, type PageScripts } from './pages.js';
import { minifyCssPlugin } from './minify-css.js';
import { writeTheme } from './theme.js';
import { hashedName, writeFilesManifest, writeTags, type BuiltFile } from './files.js';
import { checkCardFields, componentModules, defaultComponents, findOverrides, siteProvided, templatesHtml, type FoundOverride } from './resolve-overrides.js';

export interface BuildUiOptions {
  siteDir: string;
  outDir: string;
  /** The build manifest; when given, `result-card.html` is checked against its card schemas. */
  manifest?: string;
  /** Default components to ship; "*" or missing means all of them. */
  components?: string[] | '*';
  /** Built-in theme name; the default theme if missing. */
  theme?: string;
  /** The site's map modules (`map.plugins`), as paths under its project folder. */
  plugins?: string[];
  /** The module whose `normaliseConfig` the pages run on the page's config block; contracts' canonical one if missing. */
  configNormaliser?: string;
}

export interface BuildUiResult {
  /** The components bundle: the listed components, plus page-template support when the site has components of its own. */
  file: string;
  /** The site's component files as page templates, to include in the page. */
  templates: string;
  /** The theme stylesheet, to link from the page. */
  theme: string;
  overrides: FoundOverride[];
  /** Per page type, the page bundle and its classic scripts, as written to `outDir`. */
  pages: Record<string, PageScripts>;
  /** What `filesManifest` holds: each file a page links, by logical name, with its integrity. */
  files: Record<string, BuiltFile>;
}

// This file sits two levels below the folder holding `components/` and `contracts/`, both as source and inside the bundled CLI.
const packagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// A site without a map does not install MapLibre.
function mapLibreDir(): string | undefined {
  try {
    return dirname(createRequire(import.meta.url).resolve('maplibre-gl/package.json'));
  } catch {
    return undefined;
  }
}

/** Bundles the components, the site's `site.ts` if it has one, and its map plugins to `<outDir>/<slug>-components-<hash>.js`, one bundle per page type (see `buildPages`), writes the site's component files as `<outDir>/<slug>-templates.html`, the theme as `<outDir>/<slug>-theme-<hash>.css`, and copies MapLibre's stylesheet, when it is installed, to `<outDir>/maplibre-gl-<hash>.css`. Then writes `filesManifest` and fills the marked places in the HTML under `outDir` (see `writeTags`). */
export async function buildUi({ siteDir, outDir, manifest, components = '*', theme, plugins = [], configNormaliser = `${brand.npmScope}/contracts` }: BuildUiOptions): Promise<BuildUiResult> {
  // The entries import site.ts and the plugins by path; a relative one would be read as a package name.
  siteDir = resolve(siteDir);
  const overrides = findOverrides(siteDir);
  if (manifest) checkCardFields(siteDir, overrides, manifest);
  const names = components === '*' ? defaultComponents : components;
  for (const name of names) {
    if (!Object.hasOwn(componentModules, name)) {
      throw new Error(`Unknown component "${name}"; available: ${Object.keys(componentModules).join(', ')}`);
    }
  }
  const imports = names.map((name) => `${brand.npmScope}/${componentModules[name]}`);
  const pageComponents = overrides.some((o) => o.isNew) ? `${brand.npmScope}/components/page-components` : undefined;
  if (pageComponents) imports.push(pageComponents);
  const pluginImports = plugins.map((plugin) => {
    const path = join(siteDir, brand.projectFolder, plugin);
    if (!existsSync(path)) throw new Error(`map.plugins: ${plugin} is not in ${join(siteDir, brand.projectFolder)}`);
    return pluginImport(path, plugin);
  });
  const sitePath = join(siteDir, brand.projectFolder, 'site.ts');
  const staticImports = imports.map((path) => `import ${JSON.stringify(path)};`).join('\n');
  const entry = existsSync(sitePath) ? siteEntry(sitePath, imports) : staticImports;
  const siteModules = join(siteDir, 'node_modules');
  const maplibre = mapLibreDir();
  const shared: BuildOptions = {
    // A plugin's own import of MapLibre must reach the copy the map element uses, not one in the site's node_modules.
    alias: maplibre ? { 'maplibre-gl': maplibre } : {},
    // Workspace packages resolve to their TypeScript sources; installed ones to their dist/, since a published package has no src/ for the condition to find.
    conditions: existsSync(join(packagesDir, 'core', 'src')) ? ['source'] : [],
    bundle: true,
    // A browser cannot load a bare import, so the libraries the site has installed are bundled from its node_modules, as Hugo's js.Build did.
    nodePaths: [siteModules],
    external: siteProvided.filter((library) => !existsSync(join(siteModules, library.replace('/*', '')))),
    format: 'esm',
    entryNames: '[name]-[hash]',
    minify: true,
    target: 'es2022',
  };
  const bundled = await build({
    ...shared,
    entryPoints: [{ in: 'entry:components', out: `${brand.slug}-components` }],
    plugins: [minifyCssPlugin(packagesDir), generatedEntries({ components: [entry, ...pluginImports].join('\n') }, packagesDir)],
    metafile: true,
    outdir: outDir,
  });
  const outputs = bundled.metafile!.outputs;
  const file = join(outDir, basename(Object.keys(outputs).find((path) => outputs[path].entryPoint === 'entry:components')!));
  const { pages, scripts } = await buildPages(siteDir, outDir, packagesDir, shared, { sitePath: existsSync(sitePath) ? sitePath : undefined, pluginImports, pageComponents, configNormaliser });
  const linked: Record<string, string> = { ...scripts, components: file, theme: writeTheme(siteDir, outDir, theme) };
  if (maplibre) {
    const source = join(maplibre, 'dist', 'maplibre-gl.css');
    linked['maplibre-gl'] = join(outDir, hashedName('maplibre-gl', '.css', readFileSync(source)));
    copyFileSync(source, linked['maplibre-gl']);
  }
  const templates = join(outDir, `${brand.slug}-templates.html`);
  writeFileSync(templates, `${templatesHtml(overrides)}\n`);
  const files = writeFilesManifest(outDir, linked);
  writeTags(outDir, files);
  return { file, templates, theme: linked.theme, overrides, pages, files };
}
