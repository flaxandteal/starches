import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import type { Adapter } from './adapter.js';
import { scaffold, type ScaffoldGraph } from '@starches/templates';

/** The builder's bin; the environment variable replaces it so tests can stub it (the real one loads a native module). */
export function builderBin(): string {
  return process.env[`${brand.slug.toUpperCase()}_BUILDER_BIN`] ?? createRequire(import.meta.url).resolve(`${brand.npmScope}/builder`);
}

/** Runs the builder bin with `args`, and throws if it exits non-zero. */
export function runBuilder(args: string[]): void {
  const result = spawnSync(process.execPath, [builderBin(), ...args], { stdio: 'inherit' });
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

/** The graphs in `prebuild/graphs/resource_models/`, each with the slug its page and search files are named by. */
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

const README = `Put component overrides here. To ship only some of the default components, list them in prebuild/prebuild.json as "components": ["result-card"]; an empty list ships them all. See documentation/docs/howto-customise-a-component.md and howto-write-a-page-template.md.\n`;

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

/** Adds an empty `components` list (meaning every default component) to a prebuild.json that has none. */
function addComponentsList(file: string): void {
  if (!existsSync(file)) return;
  const config = JSON.parse(readFileSync(file, 'utf8'));
  if (config.components !== undefined) return;
  writeFileSync(file, `${JSON.stringify({ ...config, components: [] }, null, 4)}\n`);
}

/** Sets up `<projectFolder>/` in a site without overwriting anything, and says what it created and what it kept. */
export function init(siteDir: string, adapter: Adapter): InitResult {
  const result: InitResult = { created: [], kept: [], notes: [] };
  if (!existsSync(join(siteDir, 'prebuild', 'prebuild.json'))) {
    const tmp = mkdtempSync(join(tmpdir(), `${brand.slug}-init-`));
    try {
      runBuilder(['init', '--dir', tmp]);
      copyMissing(join(tmp, 'prebuild'), join(siteDir, 'prebuild'));
      addComponentsList(join(siteDir, 'prebuild', 'prebuild.json'));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  const root = join(siteDir, brand.projectFolder);
  for (const { slug, graph } of siteGraphs(siteDir)) {
    writeIfMissing(result, join(root, 'pages', `${slug}.md`), scaffold(graph));
    const aliases = graph.nodes.filter((node) => node.alias && node.datatype === 'string').map((node) => node.alias);
    writeIfMissing(result, join(root, 'search', `${slug}.yaml`), `index:\n${aliases.map((alias) => `  - ${alias}`).join('\n')}\n# card:\n#   excerpt: description\n`);
  }
  writeIfMissing(result, join(root, 'components', 'README.md'), README);
  adapter.init?.(siteDir, result);
  return result;
}
