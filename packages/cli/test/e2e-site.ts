import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, appendFileSync, cpSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { brand } from '@starches/contracts';
import { dirname, extname, join, resolve } from 'node:path';
import { stringify } from 'yaml';

const ROOT = resolve(__dirname, '../../..');
const CLI = join(ROOT, 'packages/cli/dist/bin.js');
const BUILDER = join(ROOT, 'packages/builder');

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.fgb': 'application/octet-stream'
};

/** Why the fresh-site build cannot run here, or null when it can. */
export function missingForSite(): string | null {
  if (spawnSync('hugo', ['version']).status !== 0) return 'hugo is not installed';
  if (!existsSync(CLI)) return 'the CLI is not built (npm run build:cli)';
  if (!readdirSync(BUILDER).some(f => f.endsWith('.node'))) return 'the builder native module is not built';
  if (!existsSync(join(BUILDER, 'dist'))) return 'the builder is not built (npm run pretest -w packages/builder)';
  return null;
}

function run(cmd: string, args: string[], cwd: string): string {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 });
}

/** The fixture prebuild JSON moved into one site.yaml (removing the JSON files), with a home preset that frames the data. */
function fixtureSiteYaml(prebuild: string): string {
  const take = (name: string) => {
    const json = JSON.parse(readFileSync(join(prebuild, name), 'utf8'));
    rmSync(join(prebuild, name));
    return json;
  };
  const config = take('prebuild.json');
  config.models = take('graphs.json').models;
  config.permissions = take('permissions.json');
  config.presets = { map: { home: { center: [-6.81, 54.49], zoom: 11 } } };
  return stringify(config);
}

/** Builds a fresh Hugo site over the fixture data with the CLI (init, build, hugo) and returns its public/ folder. */
export function buildSite(): string {
  const site = join(mkdtempSync(join(tmpdir(), 'e2e-site-')), 'site');
  run('hugo', ['new', 'site', site, '--format', 'yaml'], ROOT);
  const hugoYaml = join(site, 'hugo.yaml');
  writeFileSync(hugoYaml, readFileSync(hugoYaml, 'utf8').replace(/^baseURL: .*/m, 'baseURL: /'));
  run('npm', ['init', '-y'], site);
  // Feature libraries the frontend imports but no package declares yet; maplibre-gl is pinned because maplibre-arcgis would pull 6.x.
  run('npm', ['install', '--no-audit', '--no-fund', 'maplibre-gl@~5.24.0', '@mapbox/mapbox-gl-draw@^1.5.1', '@esri/maplibre-arcgis@^1.0.0', 'swiper@^12.0.3', 'html-to-pdfmake@^2.5.32'], site);
  // Hugo's js.Build resolves from the site's own node_modules, so link in every repo dependency npm did not install.
  const modules = join(ROOT, 'node_modules');
  for (const name of readdirSync(modules)) {
    const names = name.startsWith('@') ? readdirSync(join(modules, name)).map(n => `${name}/${n}`) : [name];
    for (const rel of names) {
      const target = join(site, 'node_modules', rel);
      if (existsSync(target)) continue;
      mkdirSync(dirname(target), { recursive: true });
      symlinkSync(join(modules, rel), target);
    }
  }
  symlinkSync(ROOT, join(site, `node_modules/${brand.slug}`));
  cpSync(join(ROOT, 'packages/fixtures/data/prebuild'), join(site, 'prebuild'), { recursive: true });
  writeFileSync(join(site, 'site.yaml'), fixtureSiteYaml(join(site, 'prebuild')));
  const init = run(process.execPath, [CLI, 'init'], site);
  appendFileSync(hugoYaml, init.slice(init.indexOf('add to your Hugo config:')).split('\n').slice(2).join('\n'));
  writeFileSync(join(site, 'content/asset-list.md'), '---\ntitle: Asset list\nlayout: asset-list\n---\n');
  run(process.execPath, [CLI, 'build', '--out', 'static'], site);
  run('hugo', [], site);
  return join(site, 'public');
}

/** Serves a folder over HTTP on a free port; resolves to the base URL and a close function. */
export function serve(root: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    let file = join(root, path);
    if (!file.startsWith(root)) return void res.writeHead(403).end();
    if (existsSync(file) && !extname(file) && existsSync(join(file, 'index.html'))) file = join(file, 'index.html');
    if (!existsSync(file) || isDir(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise(done => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      done({ url: `http://127.0.0.1:${port}/`, close: () => new Promise(r => server.close(() => r())) });
    });
  });
}

const isDir = (p: string) => { try { readdirSync(p); return true; } catch { return false; } };
