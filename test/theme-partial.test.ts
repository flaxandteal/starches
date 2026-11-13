// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildUi } from '@starches/ui-build';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the theme partial');

const work = mkdtempSync(path.join(tmpdir(), 'theme-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));

const site = path.join(work, 'site');

// Builds a one-page site that renders only the theme partial, and returns the page.
function render(baseURL: string): string {
  const partials = `partials/${brand.projectFolder}`;
  mkdirSync(path.join(site, 'data'), { recursive: true });
  mkdirSync(path.join(site, 'layouts', partials), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  for (const name of ['theme.html', 'built-file.html', 'built-files.html']) {
    cpSync(path.join(root, 'adapters/hugo/layouts', partials, name), path.join(site, 'layouts', partials, name));
  }
  writeFileSync(path.join(site, 'layouts/index.html'), `{{ partial "${brand.projectFolder}/theme.html" . }}`);
  writeFileSync(path.join(site, 'hugo.yaml'), `baseURL: ${baseURL}\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n`);
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);
  return readFileSync(path.join(out, 'index.html'), 'utf8');
}

describe.skipIf(!hasHugo)('theme partial', () => {
  let built: Awaited<ReturnType<typeof buildUi>>;
  beforeAll(async () => {
    built = await buildUi({ siteDir: mkdtempSync(join(tmpdir(), 'theme-partial-site-')), outDir: path.join(site, 'static') });
  });

  it('links the stylesheet buildUi writes, with its integrity', () => {
    const { theme, files } = built;
    const integrity = files.theme.integrity.replaceAll('+', '&#43;');
    expect(render('http://localhost/')).toBe(`<link rel="stylesheet" href="/${basename(theme)}" integrity="${integrity}" crossorigin="anonymous">`);
  });

  it('keeps a base path in the link', () => {
    expect(render('http://localhost/sub/')).toMatch(new RegExp(`href="/sub/${brand.slug}-theme-[A-Z0-9]{8}\\.css"`));
  });
});
