// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the image gallery partial');

const work = mkdtempSync(path.join(tmpdir(), 'image-gallery-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));
const partial = `partials/${brand.projectFolder}/image-gallery.html`;

// Builds a one-page site with the given page template and returns the built page.
function render(name: string, page: string): string {
  const site = path.join(work, name);
  mkdirSync(path.join(site, 'data'), { recursive: true });
  mkdirSync(path.dirname(path.join(site, 'layouts', partial)), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  cpSync(path.join(root, 'adapters/hugo/layouts', partial), path.join(site, 'layouts', partial));
  writeFileSync(path.join(site, 'layouts/index.html'), page);
  writeFileSync(path.join(site, 'hugo.yaml'), 'baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n');
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);
  return readFileSync(path.join(out, 'index.html'), 'utf8');
}

describe.skipIf(!hasHugo)('image gallery partial', () => {
  it('places the gallery with the Swiper stylesheet', () => {
    const html = render('placed', `{{ partial "${brand.projectFolder}/image-gallery.html" . }}`);
    expect(html).toContain('swiper-bundle.min.css');
    expect(html).toContain(`<${brand.elementPrefix}-image-gallery show-modal></${brand.elementPrefix}-image-gallery>`);
  });

  it('a page that does not place it has no Swiper stylesheet', () => {
    const html = render('absent', '<p>no gallery</p>');
    expect(html).toContain('no gallery');
    expect(html).not.toContain('swiper');
  });

  it('wiring only: asset.html names the partial (the page itself is too heavy to build here)', () => {
    const asset = readFileSync(path.join(root, 'adapters/hugo/layouts/partials', brand.projectFolder, 'asset.html'), 'utf8');
    expect(asset).toContain('image-gallery.html');
  });
});
