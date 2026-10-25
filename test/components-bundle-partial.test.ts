// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the components bundle partial');

const work = mkdtempSync(path.join(tmpdir(), 'components-bundle-'));
const links: string[] = [];
afterAll(() => {
  links.forEach((link) => unlinkSync(link));
  rmSync(work, { recursive: true, force: true });
});

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));
const modulesKey = `${brand.slug}-modules`;

// Builds a one-page site whose page template is `page`, and returns the built page and its script files.
function render(name: string, page: string, siteTs?: string, bundlePartial?: string): { html: string; scripts: string[] } {
  const site = path.join(work, name);
  const partials = path.join(site, `layouts/partials/${brand.projectFolder}`);
  mkdirSync(partials, { recursive: true });
  mkdirSync(path.join(site, 'data'), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  for (const file of ['components-bundle.html', 'component-templates.html']) {
    cpSync(path.join(root, `adapters/hugo/layouts/partials/${brand.projectFolder}/${file}`), path.join(partials, file));
  }
  mkdirSync(path.join(site, brand.projectFolder, 'components'), { recursive: true });
  writeFileSync(path.join(site, brand.projectFolder, 'components/result-card.html'), '<p data-field="title">OVERRIDE-MARKER</p>');
  if (bundlePartial) writeFileSync(path.join(partials, 'components-bundle.html'), bundlePartial);
  if (siteTs) writeFileSync(path.join(site, brand.projectFolder, 'site.ts'), siteTs);
  writeFileSync(path.join(site, "layouts/index.html"), `<p>page</p>${page}`);
  // The scripts import lit from node_modules, which Hugo looks for beside the site.
  symlinkSync(path.join(root, 'node_modules'), path.join(site, 'node_modules'));
  links.push(path.join(site, 'node_modules'));
  const mount = (folder: string) =>
    `  - source: ${path.join(root, 'packages', folder, 'src')}\n    target: assets/${brand.npmScope}/${folder}\n`;
  writeFileSync(
    path.join(site, 'hugo.yaml'),
    `baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\nmodule:\n  mounts:\n` +
      ['layouts', 'data', 'assets'].map((f) => `  - source: ${f}\n    target: ${f}\n`).join('') +
      mount('components') +
      mount('contracts') +
      mount('core') +
      `  - source: ${brand.projectFolder}\n    target: assets/${brand.projectFolder}\n`
  );
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet', '--environment', 'development']);
  const html = readFileSync(path.join(out, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => readFileSync(path.join(out, m[1]), 'utf8'));
  return { html, scripts };
}

// The files esbuild bundled, from the inline source map of a development build.
function sourcesOf(script: string): string[] {
  const encoded = script.match(/sourceMappingURL=data:application\/json;base64,(\S+)/)?.[1] ?? '';
  return JSON.parse(Buffer.from(encoded, 'base64').toString()).sources;
}

const register = (...modules: string[]) =>
  `{{ .Page.Store.Add "${modulesKey}" (slice ${modules.map((m) => `"${m}"`).join(' ')}) }}`;
const partial = `{{ partial "${brand.projectFolder}/components-bundle.html" . }}`;

describe.skipIf(!hasHugo)('components bundle partial', () => {
  it('outputs one module script with one copy of lit for the registered components', () => {
    const { html, scripts } = render(
      'two',
      `${register('components/result-card')}${register('components/result-card', 'components/context')}${partial}`
    );
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('type="module"');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain('define("result-card"');
    const sources = sourcesOf(scripts[0]);
    expect(sources.filter((s) => s.endsWith('node_modules/lit-html/src/lit-html.ts'))).toHaveLength(1);
    expect(sources.filter((s) => s.endsWith('components/src/context.ts'))).toHaveLength(1);
  });

  it('emits the site component templates before the bundle script', () => {
    const { html } = render('templates', `${register('components/result-card')}${partial}`);
    const template = html.indexOf(`<template data-${brand.slug}="result-card">`);
    expect(template).toBeGreaterThan(-1);
    expect(html).toContain('OVERRIDE-MARKER');
    expect(template).toBeLessThan(html.indexOf('<script'));
  });

  it('outputs nothing when no component is registered', () => {
    expect(render('none', partial).html).not.toContain('<script');
  });

  it('outputs nothing from a second call on the same page', () => {
    const { html } = render('twice', `${register('components/result-card')}${partial}${partial}`);
    expect(html.match(/<script/g)).toHaveLength(1);
  });

  it('imports site.ts first when the site has one, catching a throw as an error event', () => {
    const { scripts } = render('site-ts', `${register('components/result-card')}${partial}`, "throw new Error('SITE-TS-MARKER');");
    expect(scripts).toHaveLength(1);
    const code = scripts[0];
    expect(code).toContain('SITE-TS-MARKER');
    expect(code).toContain("emit(\"error\"");
    expect(code.indexOf('SITE-TS-MARKER')).toBeLessThan(code.indexOf('define("result-card"'));
  });

  it('builds the same bundle as the partial before site.ts support when there is no site.ts', () => {
    const page = `${register('components/result-card')}${partial}`;
    const before = execFileSync('git', ['show', `5deb7dc:adapters/hugo/layouts/partials/${brand.projectFolder}/components-bundle.html`], { cwd: root, encoding: 'utf8' });
    const now = render('no-site-ts', page).scripts[0];
    expect(now).toContain('define("result-card"');
    expect(render('old-partial', page, undefined, before).scripts[0]).toBe(now);
  });
});
