// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the head partial');

const work = mkdtempSync(path.join(tmpdir(), 'head-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));

// Builds a one-page site that renders only the head partial, and returns the page.
function render(): string {
  const site = path.join(work, 'site');
  const partial = `partials/${brand.projectFolder}/head.html`;
  mkdirSync(path.join(site, 'assets'), { recursive: true });
  mkdirSync(path.dirname(path.join(site, 'layouts', partial)), { recursive: true });
  writeFileSync(path.join(site, 'assets/gtm.js'), '// GTM-MARKER');
  cpSync(path.join(root, 'adapters/hugo/layouts', partial), path.join(site, 'layouts', partial));
  writeFileSync(path.join(site, 'layouts/index.html'), `{{ partial "${brand.projectFolder}/head.html" . }}`);
  writeFileSync(path.join(site, 'hugo.yaml'), 'baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\nparams:\n  ga4token: G-TEST\n');
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);
  return readFileSync(path.join(out, 'index.html'), 'utf8');
}

describe.skipIf(!hasHugo)('head partial', () => {
  it('loads the tag manager script and no Handlebars script', () => {
    const html = render();
    expect(html).toContain('<script src="/js/gtm.js">');
    expect(html).not.toMatch(/handlebars|precompiled-templates/i);
  });
});
