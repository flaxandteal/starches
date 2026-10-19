import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brand } from '@starches/contracts';
import { build } from 'esbuild';
import { findOverrides, overridesPlugin, type FoundOverride } from './resolve-overrides.js';

export interface BuildUiOptions {
  siteDir: string;
  outDir: string;
}

export interface BuildUiResult {
  file: string;
  overrides: FoundOverride[];
}

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Bundles the components with the site's overrides into one ES module at `<outDir>/<slug>-components.js`. */
export async function buildUi({ siteDir, outDir }: BuildUiOptions): Promise<BuildUiResult> {
  const overrides = findOverrides(siteDir);
  const file = join(outDir, `${brand.slug}-components.js`);
  await build({
    stdin: {
      contents: `import '${brand.npmScope}/components';\nimport '${brand.slug}:overrides';`,
      resolveDir: packageDir,
    },
    plugins: [overridesPlugin(overrides, packageDir)],
    bundle: true,
    format: 'esm',
    minify: true,
    target: 'es2022',
    outfile: file,
  });
  return { file, overrides };
}
