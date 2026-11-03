import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { inject } from 'vitest';
import { SITE_LIBRARIES } from '../src/init';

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

/** Builds the e2e site once per test run (the first caller builds, the rest wait) and returns its public/ folder. */
export async function buildSite(): Promise<string> {
  const run = inject('e2eSiteRun');
  const site = join(run, 'site');
  const done = join(run, 'done');
  const failed = join(run, 'failed');
  try {
    mkdirSync(join(run, 'lock'));
  } catch {
    while (!existsSync(done)) {
      if (existsSync(failed)) throw new Error(`the e2e site build failed in another suite: ${readFileSync(failed, 'utf8')}`);
      await sleep(500);
    }
    return join(site, 'public');
  }
  try {
    buildFreshSite(site);
  } catch (error) {
    writeFileSync(failed, String(error));
    throw error;
  }
  writeFileSync(done, '');
  return join(site, 'public');
}

/** A fresh Hugo site over the fixture data, the way the getting-started guide makes one (init, build, hugo), with the site libraries linked from the install cache. */
function buildFreshSite(site: string): void {
  console.info(`e2e site: building ${site}`);
  run('hugo', ['new', 'site', site, '--format', 'yaml'], ROOT);
  // The Arches export only: the fixture's prebuild JSON config is what init now writes, and place-missing-id.json is a deliberately broken record.
  for (const folder of ['graphs', 'business_data', 'reference_data']) {
    cpSync(join(ROOT, 'packages/fixtures/data/prebuild', folder), join(site, 'prebuild', folder), { recursive: true });
  }
  rmSync(join(site, 'prebuild/business_data/place-missing-id.json'));
  linkEntries(siteLibraries(), join(site, 'node_modules'));
  run(process.execPath, [CLI, 'init', '--link', ROOT, '--yes'], site);
  writeFileSync(join(site, 'content/asset-list.md'), '---\ntitle: Asset list\nlayout: asset-list\n---\n');
  writeFileSync(join(site, 'content/graph.md'), '---\ntitle: Resource models\nlayout: graph-detail\n---\n');
  run(process.execPath, [CLI, 'build', '--out', 'static'], site);
  run('hugo', [], site);
}

/** The site libraries' node_modules, installed once per library list and repo lockfile and kept between runs. */
function siteLibraries(): string {
  const key = createHash('sha256')
    .update(JSON.stringify(SITE_LIBRARIES))
    .update(readFileSync(join(ROOT, 'package-lock.json')))
    .digest('hex')
    .slice(0, 16);
  const cache = join(ROOT, 'node_modules/.cache/e2e-site', key);
  if (existsSync(cache)) {
    console.info(`e2e site: reusing the site libraries in ${cache}`);
    return join(cache, 'node_modules');
  }
  console.info(`e2e site: installing the site libraries into ${cache}`);
  mkdirSync(join(cache, '..'), { recursive: true });
  const fresh = mkdtempSync(`${cache}-`);
  writeFileSync(join(fresh, 'package.json'), JSON.stringify({ private: true, dependencies: SITE_LIBRARIES }));
  run('npm', ['install', '--no-audit', '--no-fund'], fresh);
  try {
    renameSync(fresh, cache);
  } catch {
    // Another run installed the same key first.
    rmSync(fresh, { recursive: true, force: true });
  }
  return join(cache, 'node_modules');
}

/** Symlinks each package in `from` into `to`, scoped ones one level down, so nothing written into `to` lands in the cache. */
function linkEntries(from: string, to: string): void {
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const names = name.startsWith('@') ? readdirSync(join(from, name)).map((scoped) => `${name}/${scoped}`) : [name];
    for (const rel of names) {
      mkdirSync(join(to, rel, '..'), { recursive: true });
      symlinkSync(join(from, rel), join(to, rel));
    }
  }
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
