import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts';
import { loadSiteFile, SITE_FILE } from '@starches/contracts/site-file';
import type { Adapter } from '@starches/cli/adapter.js';
import { accessibilityStatement } from '@starches/cli/accessibility-statement.js';
import { writeIfMissing, type WriteResult } from '@starches/cli/init.js';
import { plainAdapter } from '@starches/plain-adapter';
import { normaliseHugoConfig } from './config/normalise-config.js';

export const HUGO_CONFIGS = ['hugo.toml', 'hugo.yaml', 'hugo.json', 'config.toml', 'config.yaml', 'config.json'];
const MOUNTED_FOLDERS = ['layouts', 'static', 'assets', 'i18n', 'data'];
// Folders the Hugo adapter holds: where they sit inside the package, and where they mount.
const ADAPTER_FOLDERS = ['layouts', 'i18n', 'static/css', 'static/js'];

/** The Hugo mounts that take the packages from node_modules, as an alternative to the Hugo module. */
// Must match the package mounts in the root hugo.toml (035): bundles import these by scope name.
const BROWSER_PACKAGES = ['contracts', 'core', 'pagefind', 'map', 'components', 'templates', 'ros-madair'];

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
    ...mount(SITE_FILE, `data/${SITE_FILE}`),
    ...mount(`node_modules/${brand.slug}/adapters/hugo/config/legacy-aliases.json`, 'data/legacyaliases.json'),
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
map: home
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

const resolvedParams = new Map<string, Record<string, any> | undefined>();

/** Asks Hugo, once per site, for its resolved config and returns `params.<slug>`; undefined, with the reason printed, if Hugo cannot be run. */
function hugoParams(siteDir: string): Record<string, any> | undefined {
  if (resolvedParams.has(siteDir)) return resolvedParams.get(siteDir);
  let params: Record<string, any> | undefined;
  try {
    const resolved = JSON.parse(execFileSync('hugo', ['config', '--format', 'json'], { cwd: siteDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    params = resolved.params?.[brand.slug.toLowerCase()] ?? {};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error as any).stderr) throw error;
    console.log(`Could not read params.${brand.slug} from Hugo (${(error as Error).message.split('\n')[0]}); using the defaults.`);
  }
  resolvedParams.set(siteDir, params);
  return params;
}

// site.yaml wins; Hugo is asked only for a key site.yaml leaves out.
function setting<T>(siteDir: string, read: (config: Record<string, any>) => T | undefined): T | undefined {
  const fromSite = read(loadSiteFile(siteDir).config);
  if (fromSite !== undefined) return fromSite;
  const params = hugoParams(siteDir);
  return params && read(normaliseHugoConfig(params).config);
}

function hugoComponents(siteDir: string): string[] | undefined {
  const components = setting(siteDir, (config) => config.components);
  if (components !== undefined && !(Array.isArray(components) && components.every((name) => typeof name === 'string'))) {
    throw new Error('components must be a list of component names');
  }
  return components;
}

function hugoTheme(siteDir: string): string | undefined {
  const name = setting(siteDir, (config) => config.theme?.name);
  if (name !== undefined && typeof name !== 'string') throw new Error('theme.name must be a string');
  return name;
}

function hugoPlugins(siteDir: string): string[] | undefined {
  return setting(siteDir, (config) => config.map?.plugins);
}

/** Hugo sites still get the CLI's component bundle until the partials build it (108). */
export const hugoAdapter: Adapter = {
  name: 'hugo',
  components: hugoComponents,
  theme: hugoTheme,
  plugins: hugoPlugins,
  bundle: plainAdapter.bundle,
  init(siteDir, result) {
    scaffoldHugo(siteDir, result);
    result.notes.push(
      `\nTo use the packages from node_modules instead of the Hugo module, add to your Hugo config:\n\n${mountsSnippet()}`,
    );
  },
};
