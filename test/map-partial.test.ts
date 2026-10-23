// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the map partial');

const work = mkdtempSync(path.join(tmpdir(), 'map-partial-'));
const links: string[] = [];
afterAll(() => {
  links.forEach((link) => unlinkSync(link));
  rmSync(work, { recursive: true, force: true });
});

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));
// The page bundles are stubbed: this checks the markup and script order, not the page code.
const gated = ['map', 'search', 'csp-actions', 'pagefind-wasm-fallback'];

let html = '';
let scripts: { src: string; text: string }[] = [];

// The files esbuild bundled, from the inline source map of a development build.
function sourcesOf(script: string): string[] {
  const encoded = script.match(/sourceMappingURL=data:application\/json;base64,(\S+)/)?.[1];
  return encoded ? JSON.parse(Buffer.from(encoded, 'base64').toString()).sources : [];
}

// Builds a one-page site from the adapter's layouts whose home page is the map partial.
beforeAll(() => {
  if (!hasHugo) return;
  cpSync(path.join(root, 'adapters/hugo/layouts'), path.join(work, 'layouts'), { recursive: true });
  cpSync(path.join(root, 'adapters/hugo/i18n'), path.join(work, 'i18n'), { recursive: true });
  mkdirSync(path.join(work, 'data'), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(work, 'data/brand.json'));
  mkdirSync(path.join(work, 'assets'), { recursive: true });
  for (const name of gated) writeFileSync(path.join(work, `assets/${name}.ts`), `console.log("${name.toUpperCase()}-STUB");\n`);
  writeFileSync(path.join(work, 'layouts/index.html'), `{{ partial "${brand.projectFolder}/map.html" . }}`);
  mkdirSync(path.join(work, 'content'), { recursive: true });
  writeFileSync(path.join(work, 'content/_index.md'), '---\ncenter: "[144, -22.5]"\nzoom: 4.5\nmobileZoom: 3\n---\n');
  // The components bundle imports maplibre and lit from node_modules, which Hugo looks for beside the site.
  symlinkSync(path.join(root, 'node_modules'), path.join(work, 'node_modules'));
  links.push(path.join(work, 'node_modules'));
  const mount = (folder: string) =>
    `  - source: ${path.join(root, 'packages', folder, 'src')}\n    target: assets/${brand.npmScope}/${folder}\n`;
  writeFileSync(
    path.join(work, 'hugo.yaml'),
    `baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\nmodule:\n  mounts:\n` +
      ['layouts', 'data', 'assets', 'i18n', 'content'].map((f) => `  - source: ${f}\n    target: ${f}\n`).join('') +
      ['map', 'components', 'contracts'].map(mount).join('')
  );
  const out = path.join(work, 'public');
  execFileSync('hugo', ['--source', work, '--destination', out, '--quiet', '--environment', 'development']);
  html = readFileSync(path.join(out, 'index.html'), 'utf8');
  scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => ({ src: m[1], text: readFileSync(path.join(out, m[1]), 'utf8') }));
}, 120000);

describe.skipIf(!hasHugo)('map partial', () => {
  it('places one map element with the front-matter attributes and the toolbar label', () => {
    const tag = `${brand.elementPrefix}-map`;
    const elements = [...html.matchAll(new RegExp(`<${tag}\\s[^>]*>`, 'g'))].map((m) => m[0]);
    expect(elements).toHaveLength(1);
    expect(elements[0]).toContain('center="[144, -22.5]"');
    expect(elements[0]).toContain('zoom="4.5"');
    expect(elements[0]).toContain('mobile-zoom="3"');
    expect(elements[0]).toContain('toolbar-label="Map controls"');
    expect(html).not.toContain('class="map"');
  });

  it('loads the gated bundles before one components bundle that defines the map element', () => {
    const components = scripts.filter(({ text }) => /define\d*\("map"/.test(text));
    expect(components).toHaveLength(1);
    const componentsAt = scripts.indexOf(components[0]);
    for (const name of ['map', 'search']) {
      const at = scripts.findIndex(({ text }) => text.includes(`${name.toUpperCase()}-STUB`));
      expect(at, name).toBeGreaterThanOrEqual(0);
      expect(at, name).toBeLessThan(componentsAt);
    }
    const litCopies = scripts.flatMap(({ text }) => sourcesOf(text)).filter((s) => s.endsWith('node_modules/lit-html/src/lit-html.ts'));
    expect(litCopies).toHaveLength(1);
  });
});
