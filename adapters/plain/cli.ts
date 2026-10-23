import { join } from 'node:path';
import { brand } from '@starches/contracts';
import { buildUi } from '@starches/ui-build';
import type { Adapter } from '@starches/cli/adapter.js';

/** Sites without a generator get the component bundle from the CLI. */
export const plainAdapter: Adapter = {
  name: 'plain',
  async bundle({ siteDir, out, components }) {
    const { templates } = await buildUi({ siteDir, outDir: out, manifest: join(out, brand.manifestFile), components });
    console.log(`component templates: ${templates}`);
  },
};
