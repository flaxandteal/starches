import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '@starches/contracts';
import { build } from 'esbuild';
import { checkCardFields, findOverrides, templatesHtml, type FoundOverride } from './resolve-overrides.js';

export interface BuildUiOptions {
  siteDir: string;
  outDir: string;
  /** The build manifest; when given, `result-card.html` is checked against its card schemas. */
  manifest?: string;
}

export interface BuildUiResult {
  /** The components bundle, the same for every site. */
  file: string;
  /** The site's component files as page templates, to include in the page. */
  templates: string;
  overrides: FoundOverride[];
}

// This file sits two levels below the folder holding `components/` and `contracts/`, both as source and inside the bundled CLI.
const packagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Bundles the components to `<outDir>/<slug>-components.js` and writes the site's component files as `<outDir>/<slug>-templates.html`. */
export async function buildUi({ siteDir, outDir, manifest }: BuildUiOptions): Promise<BuildUiResult> {
  const overrides = findOverrides(siteDir);
  if (manifest) checkCardFields(siteDir, overrides, manifest);
  const file = join(outDir, `${brand.slug}-components.js`);
  await build({
    stdin: {
      contents: `import '${brand.npmScope}/components';`,
      resolveDir: packagesDir,
    },
    // An explicit alias, because esbuild ignores tsconfig `paths` for files under a site's `node_modules`.
    alias: {
      [`${brand.npmScope}/components`]: join(packagesDir, 'components', 'src', 'index.ts'),
      [`${brand.npmScope}/contracts`]: join(packagesDir, 'contracts', 'src', 'index.ts'),
    },
    bundle: true,
    format: 'esm',
    minify: true,
    target: 'es2022',
    outfile: file,
  });
  const templates = join(outDir, `${brand.slug}-templates.html`);
  writeFileSync(templates, `${templatesHtml(overrides)}\n`);
  return { file, templates, overrides };
}
