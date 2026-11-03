import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, parseDocument } from 'yaml';
import { brand } from '@starches/contracts';
import { CONFIG_FOLDER, loadSiteFile, SITE_FILE } from '@starches/contracts/site-file';
import type { Adapter } from '@starches/cli/adapter.js';
import { accessibilityStatement } from '@starches/cli/accessibility-statement.js';
import { writeIfMissing, type InitOptions, type InitResult, type WriteResult } from '@starches/cli/init.js';
import { plainAdapter } from '@starches/plain-adapter';
import { normaliseHugoConfig } from './config/normalise-config.js';

export const HUGO_CONFIGS = ['hugo.toml', 'hugo.yaml', 'hugo.json', 'config.toml', 'config.yaml', 'config.json'];
const MOUNTED_FOLDERS = ['layouts', 'static', 'assets', 'i18n', 'data'];
// Folders the Hugo adapter holds: where they sit inside the package, and where they mount.
const ADAPTER_FOLDERS = ['layouts', 'i18n', 'static/css', 'static/js'];

/** The Hugo mounts that take the layouts and files from node_modules, as an alternative to the Hugo module; `build --out static` writes the page bundles where the `static` mount publishes them. */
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
    ...mount('node_modules/alizarin/dist/alizarin_bg.wasm', 'static/wasm/alizarin_bg.wasm'),
    ...mount(SITE_FILE, `data/${SITE_FILE}`),
    ...mount(CONFIG_FOLDER, 'data/siteconfig'),
    ...mount(`node_modules/${brand.slug}/adapters/hugo/config/legacy-aliases.json`, 'data/legacyaliases.json'),
  ].join('\n');
}

const BASEOF = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{ .Title }}</title>
{{ partial "${brand.slug}/head.html" . }}
{{ partial "${brand.slug}/theme-link.html" . }}
{{ partial "${brand.slug}/page-style.html" . }}
<script type="module" src="{{ "${brand.slug}-chrome.js" | relURL }}"></script>
</head>
<body>
{{ partial "${brand.slug}/site-header.html" . }}
<main id="main" tabindex="-1">
{{ block "main" . }}{{ end }}
</main>
{{ partial "${brand.slug}/site-footer.html" . }}
</body>
</html>
`;

// A content page such as the accessibility statement: breadcrumbs, the page header, then the text.
const SINGLE = `{{ define "main" }}
{{- $trail := slice -}}
{{- range .Ancestors.Reverse }}{{ $trail = $trail | append (dict "label" .LinkTitle "url" .RelPermalink) }}{{ end -}}
{{- $trail = $trail | append (dict "label" .LinkTitle) }}
<div data-area="content">
<${brand.elementPrefix}-breadcrumbs trail="{{ $trail | jsonify }}"></${brand.elementPrefix}-breadcrumbs>
<${brand.elementPrefix}-page-header heading="{{ .Title }}"{{ with .Description }} lead="{{ . }}"{{ end }}></${brand.elementPrefix}-page-header>
{{ .Content }}
</div>
{{ end }}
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
  writeIfMissing(result, join(siteDir, 'layouts', '_default', 'single.html'), SINGLE);
  writeIfMissing(result, join(siteDir, 'content', '_index.md'), HOME_CONTENT);
  writeIfMissing(result, join(siteDir, 'content', 'asset.md'), ASSET_CONTENT);
  writeIfMissing(result, join(siteDir, 'content', 'accessibility.md'), accessibilityStatement());
}

// The keys `hugo new site` writes; any other key means someone has configured the site.
const STOCK_KEYS = ['baseURL', 'languageCode', 'locale', 'title'];
const PLACEHOLDER_BASE_URL = 'https://example.org/';

interface Mount {
  source: string;
  target: string;
}

/** Adds the mounts to a YAML Hugo config, asking first unless it is the stock config; prints them for a TOML or JSON one. */
async function mountHugoConfig(siteDir: string, result: InitResult, options: InitOptions): Promise<void> {
  const name = HUGO_CONFIGS.find((config) => existsSync(join(siteDir, config)));
  if (!name) return;
  const snippet = `\nTo use the packages from node_modules instead of the Hugo module, add to your Hugo config:\n\n${mountsSnippet()}`;
  const path = join(siteDir, name);
  if (!name.endsWith('.yaml')) {
    result.notes.push(snippet, `\n${path} is not YAML, so init did not edit it; \`hugo new site --format yaml\` writes a config init can edit.`);
    return;
  }
  const doc = parseDocument(readFileSync(path, 'utf8'));
  const current = (doc.toJS() ?? {}) as Record<string, any>;
  const mounts: Mount[] = current.module?.mounts ?? [];
  const missing = (parse(mountsSnippet()).module.mounts as Mount[]).filter(
    (wanted) => !mounts.some((mount) => mount.source === wanted.source && mount.target === wanted.target),
  );
  if (missing.length === 0 && current.build?.noJSConfigInAssets === true) {
    result.kept.push(path);
    return;
  }
  const extra = Object.keys(current).filter((key) => !STOCK_KEYS.includes(key));
  if (extra.length > 0) {
    const found = `${path} is not the config \`hugo new site\` writes: it also sets ${extra.join(', ')}.`;
    if (options.yes) {
      result.notes.push(`${found} Adding the mounts anyway (--yes).`);
    } else if (!options.ask) {
      result.notes.push(`\n${found} Run init again with --yes to add the mounts to it.`, snippet);
      return;
    } else if (!(await options.ask(`${found} Init will add the mounts to it.\ncontinue? [y/N] `))) {
      result.notes.push(snippet);
      return;
    }
  }
  if (doc.hasIn(['module', 'mounts'])) for (const mount of missing) doc.addIn(['module', 'mounts'], mount);
  else doc.setIn(['module', 'mounts'], missing);
  doc.setIn(['build', 'noJSConfigInAssets'], true);
  if (current.baseURL === PLACEHOLDER_BASE_URL) doc.set('baseURL', '/');
  writeFileSync(path, doc.toString());
  result.edited.push(path);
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

// The site config wins; Hugo is asked only for a key it leaves out.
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

/** Hugo sites get their page bundles from the CLI's build; the partials only link them. */
export const hugoAdapter: Adapter = {
  name: 'hugo',
  components: hugoComponents,
  theme: hugoTheme,
  plugins: hugoPlugins,
  bundle: plainAdapter.bundle,
  async init(siteDir, result, options) {
    scaffoldHugo(siteDir, result);
    await mountHugoConfig(siteDir, result, options);
  },
};
