import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { accessibilityStatement } from './accessibility-statement.js';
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
}

/** Writes a file unless one is already there, recording which happened. Nothing else in init writes. */
function writeIfMissing(result: WriteResult, path: string, contents: string): void {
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

const HUGO_CONFIGS = ['hugo.toml', 'hugo.yaml', 'hugo.json', 'config.toml', 'config.yaml', 'config.json'];
const MOUNTED_FOLDERS = ['layouts', 'static', 'assets', 'i18n', 'data'];
// Folders the Hugo adapter holds: where they sit inside the package, and where they mount.
const ADAPTER_FOLDERS = ['layouts', 'i18n', 'static/css', 'static/js'];

/** The Hugo mounts that take the packages from node_modules, as an alternative to the Hugo module. */
// Must match the package mounts in the root hugo.toml (035): bundles import these by scope name.
const BROWSER_PACKAGES = ['contracts', 'core', 'map', 'ros-madair'];

export function mountsSnippet(): string {
  const mount = (source: string, target: string) => [`    - source: ${source}`, `      target: ${target}`];
  return [
    'build:',
    '  noJSConfigInAssets: true',
    'module:',
    '  mounts:',
    ...MOUNTED_FOLDERS.flatMap((folder) => mount(folder, folder)),
    ...MOUNTED_FOLDERS.filter((folder) => !ADAPTER_FOLDERS.includes(folder)).flatMap((folder) => mount(`node_modules/${brand.slug}/${folder}`, folder)),
    ...ADAPTER_FOLDERS.flatMap((folder) => mount(`node_modules/${brand.slug}/adapters/hugo/${folder}`, folder)),
    ...BROWSER_PACKAGES.flatMap((name) => mount(`node_modules/${brand.slug}/packages/${name}/src`, `assets/${brand.npmScope}/${name}`)),
    ...mount('node_modules/alizarin/dist/alizarin_bg.wasm', 'static/wasm/alizarin_bg.wasm'),
    ...mount(brand.projectFolder, `assets/${brand.projectFolder}`),
  ].join('\n');
}

const BASEOF = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{{ .Title }}</title>
{{ partial "${brand.slug}/head.html" . }}
</head>
<body>
{{ block "main" . }}{{ end }}
</body>
</html>
`;

const HOME = `{{ define "main" }}
{{ partial "${brand.slug}/map.html" . }}
{{ end }}
`;

const HOME_CONTENT = `---
title: Search
includeSearch: true
center: "[0,20]"
zoom: 2
---
`;

const ASSET_CONTENT = `---
title: Asset
type: _default
layout: asset
---
`;

/** Writes the layouts and content pages a `hugo new site` lacks, where there is a Hugo config; says so if there is none. */
function scaffoldHugo(siteDir: string, result: WriteResult): void {
  if (!HUGO_CONFIGS.some((name) => existsSync(join(siteDir, name)))) {
    console.log('No Hugo config found, so no layouts or content were written; run `hugo new site` first.');
    return;
  }
  writeIfMissing(result, join(siteDir, 'layouts', '_default', 'baseof.html'), BASEOF);
  writeIfMissing(result, join(siteDir, 'layouts', '_default', 'home.html'), HOME);
  writeIfMissing(result, join(siteDir, 'content', '_index.md'), HOME_CONTENT);
  writeIfMissing(result, join(siteDir, 'content', 'asset.md'), ASSET_CONTENT);
  writeIfMissing(result, join(siteDir, 'content', 'accessibility.md'), accessibilityStatement());
}

/** Adds an empty `components` list (meaning every default component) to a prebuild.json that has none. */
function addComponentsList(file: string): void {
  if (!existsSync(file)) return;
  const config = JSON.parse(readFileSync(file, 'utf8'));
  if (config.components !== undefined) return;
  writeFileSync(file, `${JSON.stringify({ ...config, components: [] }, null, 4)}\n`);
}

/** Sets up `<projectFolder>/` in a site without overwriting anything, and says what it created and what it kept. */
export function init(siteDir: string): InitResult {
  const result: InitResult = { created: [], kept: [] };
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
  scaffoldHugo(siteDir, result);
  return result;
}
