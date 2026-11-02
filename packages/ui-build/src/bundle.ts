import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '@starches/contracts';
import { build, type BuildOptions } from 'esbuild';
import { buildPages, type PageScripts } from './pages.js';
import { writeTheme } from './theme.js';
import { checkCardFields, componentModules, defaultComponents, findOverrides, siteProvided, templatesHtml, type FoundOverride } from './resolve-overrides.js';

export interface BuildUiOptions {
  siteDir: string;
  outDir: string;
  /** The build manifest; when given, `result-card.html` is checked against its card schemas. */
  manifest?: string;
  /** Default components to ship; empty or missing means all of them. */
  components?: string[];
  /** Built-in theme name; the default theme if missing. */
  theme?: string;
  /** The site's map modules (`map.plugins`), as paths under its project folder. */
  plugins?: string[];
}

export interface BuildUiResult {
  /** The components bundle: the listed components, plus page-template support when the site has components of its own. */
  file: string;
  /** The site's component files as page templates, to include in the page. */
  templates: string;
  /** The theme stylesheet, to link from the page. */
  theme: string;
  overrides: FoundOverride[];
  /** Per page type, the page bundle and its add-ons, as written to `outDir`. */
  pages: Record<string, PageScripts>;
}

// This file sits two levels below the folder holding `components/` and `contracts/`, both as source and inside the bundled CLI.
const packagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Imported after the components, and dynamically so a plugin that throws as it loads leaves the map working; the Hugo partial writes the same line.
const pluginImport = (path: string, plugin: string) => `import(${JSON.stringify(path)}).catch((error) => console.warn(${JSON.stringify(`map plugin ${plugin} failed to load:`)}, error));`;

// With a site.ts the entry loads it first and awaits it, so what it provides is in place before the components start; a throw is emitted as `error`. The Hugo partial writes the same entry.
function siteEntry(sitePath: string, componentPaths: string[]): string {
  return [
    `import { siteInstance } from ${JSON.stringify(`${brand.npmScope}/core`)};`,
    `try { await import(${JSON.stringify(sitePath)}); } catch (error) { siteInstance().emit('error', error instanceof Error ? error : new Error(String(error))); }`,
    ...componentPaths.map((path) => `await import(${JSON.stringify(path)});`),
  ].join('\n');
}

/** Bundles the components, the site's `site.ts` if it has one, and its map plugins to `<outDir>/<slug>-components.js`, one bundle per page type (see `buildPages`), writes the site's component files as `<outDir>/<slug>-templates.html`, and the theme as `<outDir>/<slug>-theme.css`. */
export async function buildUi({ siteDir, outDir, manifest, components = [], theme, plugins = [] }: BuildUiOptions): Promise<BuildUiResult> {
  const overrides = findOverrides(siteDir);
  if (manifest) checkCardFields(siteDir, overrides, manifest);
  const names = components.length > 0 ? components : defaultComponents;
  for (const name of names) {
    if (!(name in componentModules)) {
      throw new Error(`Unknown component "${name}"; available: ${Object.keys(componentModules).join(', ')}`);
    }
  }
  const imports = names.map((name) => {
    const [folder, stem] = componentModules[name].split('/');
    return join(packagesDir, folder, 'src', `${stem}.ts`);
  });
  if (overrides.some((o) => o.isNew)) imports.push(join(packagesDir, 'components', 'src', 'page-components.ts'));
  const pluginImports = plugins.map((plugin) => {
    const path = join(siteDir, brand.projectFolder, plugin);
    if (!existsSync(path)) throw new Error(`map.plugins: ${plugin} is not in ${join(siteDir, brand.projectFolder)}`);
    return pluginImport(path, plugin);
  });
  const file = join(outDir, `${brand.slug}-components.js`);
  const sitePath = join(siteDir, brand.projectFolder, 'site.ts');
  const staticImports = imports.map((path) => `import ${JSON.stringify(path)};`).join('\n');
  const entry = existsSync(sitePath) ? siteEntry(sitePath, imports) : staticImports;
  const shared: BuildOptions = {
    // An explicit alias, because esbuild ignores tsconfig `paths` for files under a site's `node_modules`.
    alias: {
      ...Object.fromEntries(
        readdirSync(packagesDir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => [`${brand.npmScope}/${entry.name}`, join(packagesDir, entry.name, 'src')]),
      ),
      // A plugin's own import of MapLibre must reach the copy the map element uses, not one in the site's node_modules.
      'maplibre-gl': dirname(createRequire(join(packagesDir, 'map', 'src', 'index.ts')).resolve('maplibre-gl/package.json')),
    },
    bundle: true,
    external: siteProvided,
    format: 'esm',
    minify: true,
    target: 'es2022',
  };
  await build({
    ...shared,
    stdin: {
      contents: [entry, ...pluginImports].join('\n'),
      resolveDir: packagesDir,
    },
    outfile: file,
  });
  const pages = await buildPages(siteDir, outDir, names, packagesDir, shared);
  const templates = join(outDir, `${brand.slug}-templates.html`);
  writeFileSync(templates, `${templatesHtml(overrides)}\n`);
  return { file, templates, theme: writeTheme(siteDir, outDir, theme), overrides, pages };
}
