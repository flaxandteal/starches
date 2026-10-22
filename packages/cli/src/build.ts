import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { brand } from '@starches/contracts';
import { buildUi } from '@starches/ui-build';
import { runBuilder } from './init.js';

const TEMPLATES = ['result-card-template.html', 'filter-list-template.html', 'asset-nodegroup-template.html', 'map-dialog-template.html'];

/** The root package's own `static/templates`, or undefined if the site has not installed it. */
function packageTemplates(siteDir: string): string | undefined {
  try {
    const manifest = createRequire(join(resolve(siteDir), 'package.json')).resolve(`${brand.slug}/package.json`);
    return join(dirname(manifest), 'static', 'templates');
  } catch {
    return undefined;
  }
}

/** The config to precompile with: the site's own, or one taking each template from the site if it has it, else the package. */
function templatesConfig(siteDir: string): string {
  const own = join(siteDir, `${brand.slug}.templates.json`);
  if (existsSync(own)) return own;

  const siteDirTemplates = join(siteDir, 'static', 'templates');
  const packageDir = packageTemplates(siteDir);
  const fromSite: string[] = [];
  const fromPackage: string[] = [];
  for (const name of TEMPLATES) {
    if (existsSync(join(siteDirTemplates, name))) fromSite.push(name);
    else if (packageDir && existsSync(join(packageDir, name))) fromPackage.push(name);
    else throw new Error(`${name} is in neither ${siteDirTemplates} nor the ${brand.slug} package`);
  }
  const templateSources = [{ dir: siteDirTemplates, htmlTemplates: fromSite }];
  if (packageDir) templateSources.push({ dir: packageDir, htmlTemplates: fromPackage });
  const file = join(mkdtempSync(join(tmpdir(), `${brand.slug}-templates-`)), 'templates.json');
  writeFileSync(file, JSON.stringify({ templateSources }));
  return file;
}

export interface BuildOptions {
  siteDir: string;
  out: string;
  includePrivate?: boolean;
}

/** Runs etl for each source, then index, then the templates, then the UI bundle; a failure stops the build and names the step. */
export async function build({ siteDir, out, includePrivate = false }: BuildOptions): Promise<void> {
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
  await step('templates', () =>
    runBuilder(['precompileTemplates', '--config', templatesConfig(siteDir), '--out-file', join(out, 'js', 'precompiled-templates.js')]),
  );
  await step('ui bundle', async () => {
    const { templates } = await buildUi({ siteDir, outDir: out, manifest: join(out, brand.manifestFile), components: prebuildConfig.components });
    console.log(`component templates: ${templates}`);
  });
}
