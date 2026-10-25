import { readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '@starches/contracts';
import { build } from 'esbuild';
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
}

export interface BuildUiResult {
  /** The components bundle: the listed components, plus page-template support when the site has components of its own. */
  file: string;
  /** The site's component files as page templates, to include in the page. */
  templates: string;
  /** The theme stylesheet, to link from the page. */
  theme: string;
  overrides: FoundOverride[];
}

// This file sits two levels below the folder holding `components/` and `contracts/`, both as source and inside the bundled CLI.
const packagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Bundles the components to `<outDir>/<slug>-components.js` writes the site's component files as `<outDir>/<slug>-templates.html`, and the theme as `<outDir>/<slug>-theme.css`. */
export async function buildUi({ siteDir, outDir, manifest, components = [], theme }: BuildUiOptions): Promise<BuildUiResult> {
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
  const file = join(outDir, `${brand.slug}-components.js`);
  await build({
    stdin: {
      contents: imports.map((path) => `import ${JSON.stringify(path)};`).join('\n'),
      resolveDir: packagesDir,
    },
    // An explicit alias, because esbuild ignores tsconfig `paths` for files under a site's `node_modules`.
    alias: Object.fromEntries(
      readdirSync(packagesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => [`${brand.npmScope}/${entry.name}`, join(packagesDir, entry.name, 'src')]),
    ),
    bundle: true,
    external: siteProvided,
    format: 'esm',
    minify: true,
    target: 'es2022',
    outfile: file,
  });
  const templates = join(outDir, `${brand.slug}-templates.html`);
  writeFileSync(templates, `${templatesHtml(overrides)}\n`);
  return { file, templates, theme: writeTheme(siteDir, outDir, theme), overrides };
}
