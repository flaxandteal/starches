// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the component templates partial');

const work = mkdtempSync(path.join(tmpdir(), 'component-templates-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));

// Renders only the partial in a one-page site whose components folder holds the given files.
function render(name: string, components: Record<string, string>): string {
  const site = path.join(work, name);
  const partial = `partials/${brand.projectFolder}/component-templates.html`;
  mkdirSync(path.join(site, 'data'), { recursive: true });
  mkdirSync(path.dirname(path.join(site, 'layouts', partial)), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  cpSync(path.join(root, 'adapters/hugo/layouts', partial), path.join(site, 'layouts', partial));
  writeFileSync(path.join(site, 'layouts/index.html'), `[{{ partial "${brand.projectFolder}/component-templates.html" . }}]`);
  writeFileSync(path.join(site, 'hugo.yaml'), 'baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\n');
  const dir = path.join(site, brand.projectFolder, 'components');
  mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(components)) writeFileSync(path.join(dir, file), text);
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);
  return readFileSync(path.join(out, 'index.html'), 'utf8').trim().slice(1, -1);
}

// The same files and expected text as the ui-build bundle test, so the partial and buildUi agree.
describe.skipIf(!hasHugo)('component templates partial', () => {
  it('emits one template per component, its stylesheet first, as buildUi does', () => {
    const html = render('fixture', {
      'opening-hours.html': '<p data-field="title">NEW-COMPONENT-MARKER</p>\n',
      'result-card.css': 'p { color: rgb(1, 2, 3); }\n',
      'result-card.html': '<p data-field="title">OVERRIDE-CARD-MARKER</p>\n',
    });
    expect(html).toBe(
      `<template data-${brand.slug}="opening-hours"><p data-field="title">NEW-COMPONENT-MARKER</p>\n</template>\n` +
        `<template data-${brand.slug}="result-card"><style>p { color: rgb(1, 2, 3); }\n</style><p data-field="title">OVERRIDE-CARD-MARKER</p>\n</template>`,
    );
  });

  it('emits nothing for an empty components folder', () => {
    expect(render('empty', {})).toBe('');
  });

  it('refuses a component containing </template>', () => {
    expect(() => render('bad', { 'x.html': '<p></template>' })).toThrow();
  });
});
