import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand, validateConfig } from '@starches/contracts';
import { buildUi } from '@starches/ui-build';
import type { Adapter } from '@starches/cli/adapter.js';
import { writeIfMissing } from '@starches/cli/init.js';

function readSiteConfig(siteDir: string) {
  const file = join(siteDir, brand.projectFolder, 'site.json');
  if (!existsSync(file)) return undefined;
  const { config, errors } = validateConfig(JSON.parse(readFileSync(file, 'utf8')));
  if (errors.length > 0) throw new Error(`${file}: ${errors.join('; ')}`);
  return config;
}

/** Sites without a generator get the component bundle from the CLI. */
export const plainAdapter: Adapter = {
  name: 'plain',
  components: (siteDir) => readSiteConfig(siteDir)?.components,
  theme: (siteDir) => readSiteConfig(siteDir)?.theme?.name,
  plugins: (siteDir) => readSiteConfig(siteDir)?.map?.plugins,
  init(siteDir, result) {
    writeIfMissing(result, join(siteDir, brand.projectFolder, 'site.json'), '{\n  "components": []\n}\n');
  },
  async bundle({ siteDir, out, components, theme, plugins }) {
    const built = await buildUi({ siteDir, outDir: out, manifest: join(out, brand.manifestFile), components, theme, plugins });
    console.log(`component templates: ${built.templates}`);
    console.log(`theme: ${built.theme}`);
  },
};
