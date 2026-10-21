import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts';
import { buildUi } from '@starches/ui-build';
import { runBuilder } from './init.js';

export interface BuildOptions {
  siteDir: string;
  out: string;
  includePrivate?: boolean;
}

/** Runs etl for each source, then index, then the UI bundle; a failure stops the build and names the step. */
export async function build({ siteDir, out, includePrivate = false }: BuildOptions): Promise<void> {
  const prebuild = join(siteDir, 'prebuild');
  const config = join(prebuild, 'prebuild.json');
  if (!existsSync(config)) throw new Error(`${config} not found; run "${brand.cliName} init" first`);
  const sources: { resources: string; slugPrefix?: string }[] = JSON.parse(readFileSync(config, 'utf8')).sources ?? [];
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
  await step('ui bundle', async () => {
    const { templates } = await buildUi({ siteDir, outDir: out, manifest: join(out, brand.manifestFile) });
    console.log(`component templates: ${templates}`);
  });
}
