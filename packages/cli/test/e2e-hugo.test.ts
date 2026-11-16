// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { brand } from '@starches/contracts';
import { filesManifest } from '@starches/ui-build';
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

  it('init, build and hugo succeed in a fresh site, and every script and built stylesheet has a hashed name and the integrity of its bytes', () => {
    const html = readFileSync(join(pub, 'index.html'), 'utf8');
    const tags = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="\/([^"]+)"[^>]*>/g)].filter((m) => m[1].startsWith(`${brand.slug}-`) || m[1].includes('maplibre-gl'));
    const linked = tags.map((m) => m[1].replace(/-[A-Z0-9]{8}\.(js|css)$/, ''));
    expect(linked).toEqual(expect.arrayContaining([`${brand.slug}-map`, `${brand.slug}-chrome`, `${brand.slug}-theme`, 'maplibre-gl', `${brand.slug}-csp-actions`]));
    for (const [tag, file] of tags) {
      expect(file).toMatch(/-[A-Z0-9]{8}\.(js|css)$/);
      expect(tag.replaceAll('&#43;', '+')).toContain(` integrity="sha384-${createHash('sha384').update(readFileSync(join(pub, file))).digest('base64')}" crossorigin="anonymous"`);
    }
  });

  it('the browser refuses a page bundle whose bytes do not match its integrity', async () => {
    const { url, close } = await serve(pub);
    const browser = await chromium.launch({ args: LAUNCH_ARGS });
    const mapElement = `${brand.elementPrefix}-map`;
    // Loads the home page, with a comment added to the map bundle when `tamper` is set: still valid code, so only the integrity check can stop it.
    async function load(tamper: boolean) {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      await page.route(new RegExp(`/${brand.slug}-map-[A-Z0-9]{8}\\.js$`), async (route) => {
        const response = await route.fetch();
        const body = await response.body();
        await route.fulfill({ response, body: tamper ? Buffer.concat([body, Buffer.from('\n// changed\n')]) : body });
      });
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      const defined = await page.evaluate((name) => customElements.get(name) !== undefined, mapElement);
      await page.close();
      return { defined, errors };
    }
    try {
      const intact = await load(false);
      expect(intact.defined).toBe(true);
      const tampered = await load(true);
      expect(tampered.defined).toBe(false);
      expect(tampered.errors.join('\n')).toMatch(/integrity/);
    } finally {
      await browser.close();
      await close();
    }
  });

  it('public/ has the manifest, the Pagefind index and the components bundle', () => {
    expect(JSON.parse(readFileSync(join(pub, brand.manifestFile), 'utf8')).formatVersion).toBe(1);
    expect(existsSync(join(pub, 'pagefind/pagefind.js'))).toBe(true);
    expect(readdirSync(join(pub, 'pagefind/fragment')).length).toBeGreaterThan(0);
    expect(existsSync(join(pub, JSON.parse(readFileSync(join(pub, filesManifest), 'utf8')).components.file))).toBe(true);
  });

  it('a search for a fixture place name returns a result', async () => {
    const { url, close } = await serve(pub);
    const browser = await chromium.launch({ args: LAUNCH_ARGS });
    try {
      const page = await browser.newPage();
      await page.goto(url);
      await page.locator(`${brand.elementPrefix}-search-input input`).fill('Quill');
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
