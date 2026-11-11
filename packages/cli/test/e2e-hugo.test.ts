// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { brand } from '@starches/contracts';
import { buildSite, missingForSite, serve } from './e2e-site';

const CLI = resolve(__dirname, '../dist/bin.js');
const ROOT = resolve(__dirname, '../../..');
const LAUNCH_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const reason = missingForSite();
// The site job sets this; the verify job has no native module, so there the test skips.
const required = !!process.env.SITE_E2E_REQUIRED;
if (reason && required) throw new Error(`fresh-site end-to-end test cannot run in CI: ${reason}`);

/** Every file under `dir` with its size and mtime; node_modules only by its entry names, since init links packages there. */
function snapshot(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.name === 'node_modules') files[relative(dir, path)] = readdirSync(path).sort().join(' ');
      else if (entry.isDirectory()) walk(path);
      else {
        const stat = statSync(path);
        files[relative(dir, path)] = `${stat.size} ${stat.mtimeMs}`;
      }
    }
  };
  walk(dir);
  return files;
}

describe.skipIf(reason !== null && !required)('fresh Hugo site: init, build, hugo', { timeout: 120000 }, () => {
  let pub: string;
  let site: string;

  beforeAll(async () => {
    pub = await buildSite();
    site = dirname(pub);
  }, 600000);

  it('init, build and hugo succeed in a fresh site', () => {
    expect(readFileSync(join(pub, 'index.html'), 'utf8')).toContain(`${brand.slug}-map.js`);
  });

  it('public/ has the manifest, the Pagefind index and the components bundle', () => {
    expect(JSON.parse(readFileSync(join(pub, brand.manifestFile), 'utf8')).formatVersion).toBe(1);
    expect(existsSync(join(pub, 'pagefind/pagefind.js'))).toBe(true);
    expect(readdirSync(join(pub, 'pagefind/fragment')).length).toBeGreaterThan(0);
    expect(existsSync(join(pub, `${brand.slug}-components.js`))).toBe(true);
  });

  it('a search for a fixture place name returns a result', async () => {
    const { url, close } = await serve(pub);
    const browser = await chromium.launch({ args: LAUNCH_ARGS });
    try {
      const page = await browser.newPage();
      await page.goto(url);
      await page.locator('.pagefind-modular-input').fill('Quill');
      await page.keyboard.press('Enter');
      const link = page.locator(`${brand.slug}-result-card a`, { hasText: 'Quill' });
      await link.first().waitFor();
      expect(await link.count()).toBeGreaterThan(0);
    } finally {
      await browser.close();
      await close();
    }
  });

  it('running init again after build changes nothing', () => {
    const before = snapshot(site);
    execFileSync(process.execPath, [CLI, 'init', '--link', ROOT, '--yes'], { cwd: site, stdio: 'ignore' });
    expect(Object.keys(before).length).toBeGreaterThan(0);
    expect(snapshot(site)).toEqual(before);
  });
});
