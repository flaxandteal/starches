import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts';
import { CONFIG_FOLDER, loadSiteFile, SITE_FILE } from '@starches/contracts/site-file';
import { pages } from '@starches/ui-build';
import type { Adapter } from './adapter.js';
import { runBuilder } from './init.js';

export interface BuildOptions {
  siteDir: string;
  out: string;
  includePrivate?: boolean;
  adapter: Adapter;
}

/** Runs etl for each source, then index, then the UI bundle, and prints the page bundles written; a failure stops the build and names the step. */
export async function build({ siteDir, out, includePrivate = false, adapter }: BuildOptions): Promise<void> {
  const prebuild = join(siteDir, 'prebuild');
  const site = loadSiteFile(siteDir);
  if (site.files.length === 0) throw new Error(`no ${join(siteDir, SITE_FILE)} or ${join(siteDir, CONFIG_FOLDER)}/; run "${brand.cliName} init" first`);
  const sources: { resources: string; slugPrefix?: string }[] = site.config.sources ?? [];
  const privateFlag = includePrivate ? ['--include-private'] : [];

  async function step(name: string, run: () => void | Promise<void>) {
    try {
      await run();
    } catch (error) {
      throw new Error(`${name} failed: ${(error as Error).message}`);
    }
  }

  for (const { resources, slugPrefix } of sources) {
    const file = join(siteDir, resources);
    await step(`etl ${resources}`, () => runBuilder(['etl', '--file', file, '--prefix', slugPrefix ?? '', '--site', out, ...privateFlag]));
  }
  await step('index', () =>
    runBuilder(['index', '--definitions', prebuild, '--preindex', join(prebuild, 'preindex'), '--site', out, ...privateFlag]),
  );
  await step('ui bundle', () => adapter.bundle?.({ siteDir, out, components: adapter.components?.(siteDir), theme: adapter.theme?.(siteDir), plugins: adapter.plugins?.(siteDir) }));
  for (const page of Object.keys(pages)) {
    const file = join(out, `${brand.slug}-${page}.js`);
    if (existsSync(file)) console.log(`page bundle: ${file}`);
  }
}
