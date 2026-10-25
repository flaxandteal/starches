import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts';
import type { Adapter } from './adapter.js';
import { runBuilder } from './init.js';

export interface BuildOptions {
  siteDir: string;
  out: string;
  includePrivate?: boolean;
  adapter: Adapter;
}

/** Runs etl for each source, then index, then the UI bundle; a failure stops the build and names the step. */
export async function build({ siteDir, out, includePrivate = false, adapter }: BuildOptions): Promise<void> {
  const prebuild = join(siteDir, 'prebuild');
  const config = join(prebuild, 'prebuild.json');
  if (!existsSync(config)) throw new Error(`${config} not found; run "${brand.cliName} init" first`);
  const prebuildConfig = JSON.parse(readFileSync(config, 'utf8'));
  const sources: { resources: string; slugPrefix?: string }[] = prebuildConfig.sources ?? [];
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
}
