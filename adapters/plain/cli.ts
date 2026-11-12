import { join } from 'node:path';
import { brand, configSchema, validateConfig } from '@starches/contracts';
import { loadSiteFile } from '@starches/contracts/node';
import { buildUi } from '@starches/ui-build';
import type { Adapter } from '@starches/cli';

// The runtime keys of site config, checked against the page config schema (which also covers a legacy site.json).
function readSiteConfig(siteDir: string) {
  const site = loadSiteFile(siteDir);
  const runtime = Object.fromEntries(Object.entries(site.config).filter(([key]) => key in configSchema.properties));
  const { config, errors } = validateConfig(runtime);
  if (errors.length > 0) throw new Error(`${site.files.join(', ')}: ${errors.join('; ')}`);
  return config;
}

/** Sites without a generator get the component bundle from the CLI. */
export const plainAdapter: Adapter = {
  name: 'plain',
  components: (siteDir) => readSiteConfig(siteDir).components,
  theme: (siteDir) => readSiteConfig(siteDir).theme?.name,
  plugins: (siteDir) => readSiteConfig(siteDir).map?.plugins,
  async bundle({ siteDir, out, components, theme, plugins, configNormaliser }) {
    const built = await buildUi({ siteDir, outDir: out, manifest: join(out, brand.manifestFile), components, theme, plugins, configNormaliser });
    console.log(`component templates: ${built.templates}`);
    console.log(`theme: ${built.theme}`);
  },
};
