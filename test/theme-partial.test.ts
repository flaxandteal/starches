// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildUi } from '@starches/ui-build';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the theme partial');

const work = mkdtempSync(path.join(tmpdir(), 'theme-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));

// Builds a one-page site that renders only the theme partial, and returns the page.
function render(baseURL: string): string {
  const site = path.join(work, 'site');
  const partial = `partials/${brand.projectFolder}/theme.html`;
  mkdirSync(path.join(site, 'data'), { recursive: true });
  mkdirSync(path.dirname(path.join(site, 'layouts', partial)), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  cpSync(path.join(root, 'adapters/hugo/layouts', partial), path.join(site, 'layouts', partial));
  writeFileSync(path.join(site, 'layouts/index.html'), `{{ partial "${brand.projectFolder}/theme.html" . }}`);
  writeFileSync(path.join(site, 'hugo.yaml'), `baseURL: ${baseURL}\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n`);
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);
  return readFileSync(path.join(out, 'index.html'), 'utf8');
}

describe.skipIf(!hasHugo)('theme partial', () => {
  it('links the stylesheet buildUi writes', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'theme-partial-out-'));
    const { theme } = await buildUi({ siteDir: mkdtempSync(join(tmpdir(), 'theme-partial-site-')), outDir });
    expect(render('http://localhost/')).toBe(`<link rel="stylesheet" href="/${basename(theme)}">`);
  });

  it('keeps a base path in the link', () => {
    expect(render('http://localhost/sub/')).toContain(`href="/sub/${brand.slug}-theme.css"`);
  });
});
