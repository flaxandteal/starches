import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brand } from '@starches/contracts';
import { CONFIG_FOLDER, loadSiteFile, SITE_FILE } from '@starches/contracts/node';
import { filesManifest, pages } from '@starches/ui-build';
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
  const prebuild = resolve(siteDir, 'prebuild');
  const builderOut = resolve(out);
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

  // The builder only adds to these, so without this a record deleted, or left out of this build as private, stays published.
  for (const dir of [join(prebuild, 'preindex'), join(prebuild, 'fgb'), join(builderOut, 'definitions', 'business_data'), join(builderOut, 'fgb'), join(builderOut, 'cards')]) {
    rmSync(dir, { recursive: true, force: true });
  }
  for (const { resources, slugPrefix } of sources) {
    const file = resolve(siteDir, resources);
    await step(`etl ${resources}`, () => runBuilder(['etl', '--file', file, '--prefix', slugPrefix ?? '', '--site', builderOut, ...privateFlag], siteDir));
  }
  await step('index', () =>
    runBuilder(['index', '--definitions', prebuild, '--preindex', join(prebuild, 'preindex'), '--site', builderOut, ...privateFlag], siteDir),
  );
  await step('ui bundle', () => adapter.bundle?.({ siteDir, out, components: adapter.components?.(siteDir), theme: adapter.theme?.(siteDir), plugins: adapter.plugins?.(siteDir) }));
  const manifest = join(out, filesManifest);
  if (!existsSync(manifest)) return;
  const files = JSON.parse(readFileSync(manifest, 'utf8'));
  for (const page of Object.keys(pages)) {
    if (files[page]) console.log(`page bundle: ${join(out, files[page].file)}`);
  }
}
