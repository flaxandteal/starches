import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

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

/** Builds a fresh Hugo site over the fixture data the way the getting-started guide does (init, build, hugo) and returns its public/ folder. */
export function buildSite(): string {
  const site = join(mkdtempSync(join(tmpdir(), 'e2e-site-')), 'site');
  run('hugo', ['new', 'site', site, '--format', 'yaml'], ROOT);
  // The Arches export only: the fixture's prebuild JSON config is what init now writes, and place-missing-id.json is a deliberately broken record.
  for (const folder of ['graphs', 'business_data', 'reference_data']) {
    cpSync(join(ROOT, 'packages/fixtures/data/prebuild', folder), join(site, 'prebuild', folder), { recursive: true });
  }
  rmSync(join(site, 'prebuild/business_data/place-missing-id.json'));
  run(process.execPath, [CLI, 'init', '--link', ROOT, '--yes'], site);
  writeFileSync(join(site, 'content/asset-list.md'), '---\ntitle: Asset list\nlayout: asset-list\n---\n');
  writeFileSync(join(site, 'content/graph.md'), '---\ntitle: Resource models\nlayout: graph-detail\n---\n');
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
