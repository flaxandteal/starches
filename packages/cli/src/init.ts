import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { LEGACY_WARNED_ENV, SITE_FILE } from '@starches/contracts/site-file';
import type { Adapter } from './adapter.js';
import { scaffold, scaffoldSearch, type ScaffoldGraph } from '@starches/templates';

/** The builder's bin; the environment variable replaces it so tests can stub it (the real one loads a native module). */
export function builderBin(): string {
  return process.env[`${brand.slug.toUpperCase()}_BUILDER_BIN`] ?? createRequire(import.meta.url).resolve(`${brand.npmScope}/builder`);
}

/** Runs the builder bin with `args`, and throws if it exits non-zero. */
export function runBuilder(args: string[]): void {
  // The CLI has already read the site config and printed its legacy warnings, so the builder does not repeat them.
  const env = { ...process.env, [LEGACY_WARNED_ENV]: '1' };
  const result = spawnSync(process.execPath, [builderBin(), ...args], { stdio: 'inherit', env });
  if (result.status !== 0) throw new Error(`builder ${args[0]} exited with ${result.status ?? result.signal}`);
}

export interface WriteResult {
  created: string[];
  kept: string[];
  notes: string[];
}

/** Writes a file unless one is already there, recording which happened. Nothing else in init writes. */
export function writeIfMissing(result: WriteResult, path: string, contents: string): void {
  if (existsSync(path)) {
    result.kept.push(path);
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
  result.created.push(path);
}

export interface SiteGraph {
  slug: string;
  graph: ScaffoldGraph;
}

const graphName = (graph: ScaffoldGraph) =>
  typeof graph.name === 'string' ? graph.name : (graph.name.en ?? Object.values(graph.name)[0]);

/** The graphs in `prebuild/graphs/resource_models/`, each with the slug its page file is named by. */
export function siteGraphs(siteDir: string): SiteGraph[] {
  const dir = join(siteDir, 'prebuild', 'graphs', 'resource_models');
  const found: SiteGraph[] = [];
  if (!existsSync(dir)) return found;
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const graph: ScaffoldGraph = JSON.parse(readFileSync(join(dir, file), 'utf8')).graph[0];
    const slug = (graph as { slug?: string }).slug ?? graphName(graph).toLowerCase().replace(/\W+/g, '-');
    found.push({ slug, graph });
  }
  return found;
}

export type InitResult = WriteResult;

const README = `Put component overrides here. To ship only some of the default components, list them as components: [result-card] in site.yaml; an empty list ships them all. See documentation/docs/howto-customise-a-component.md and howto-write-a-page-template.md.\n`;

const SITE_TS = `// Your own code, bundled into every page before the components start. Use only the public API:
//   siteInstance(), provide, get, on, emit, from '${brand.npmScope}/core'
//   the map registry, from '${brand.npmScope}/map'
// Nothing is registered until you uncomment something. An error thrown here is emitted as an 'error' event and the page keeps working.
import { siteInstance } from '${brand.npmScope}/core';

const site = siteInstance();

// site.on('select', (detail) => console.log('selected', detail));
void site;
`;

/** Copies the files under `from` that `to` does not have, leaving existing ones alone. */
function copyMissing(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    const target = join(to, name);
    if (statSync(source).isDirectory()) copyMissing(source, target);
    else if (!existsSync(target)) cpSync(source, target);
  }
}

/** Sets up `<projectFolder>/` in a site without overwriting anything, and says what it created and what it kept. */
export function init(siteDir: string, adapter: Adapter): InitResult {
  const result: InitResult = { created: [], kept: [], notes: [] };
  if (!existsSync(join(siteDir, SITE_FILE)) && !existsSync(join(siteDir, 'prebuild', 'prebuild.json'))) {
    const tmp = mkdtempSync(join(tmpdir(), `${brand.slug}-init-`));
    try {
      runBuilder(['init', '--dir', tmp]);
      writeIfMissing(result, join(siteDir, SITE_FILE), readFileSync(join(tmp, SITE_FILE), 'utf8'));
      copyMissing(join(tmp, 'prebuild'), join(siteDir, 'prebuild'));
      if (existsSync(join(tmp, brand.projectFolder))) copyMissing(join(tmp, brand.projectFolder), join(siteDir, brand.projectFolder));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  const root = join(siteDir, brand.projectFolder);
  for (const { slug, graph } of siteGraphs(siteDir)) {
    writeIfMissing(result, join(root, 'pages', `${slug}.md`), scaffold(graph));
    const search = join(root, 'pages', `${slug}.search.md`);
    writeIfMissing(result, search, scaffoldSearch(graph));
    if (result.created.includes(search)) {
      result.notes.push(`To use ${search}, set graphs["${graphName(graph)}"].search to "pages/${slug}.search.md" in ${SITE_FILE}.`);
    }
  }
  writeIfMissing(result, join(root, 'components', 'README.md'), README);
  writeIfMissing(result, join(root, 'site.ts'), SITE_TS);
  adapter.init?.(siteDir, result);
  return result;
}
