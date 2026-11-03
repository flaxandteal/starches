// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';
import type { AxeResults } from 'axe-core';
import { buildTokens } from '@starches/tokens';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workspaceAliases } from '../scripts/verify.mjs';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the media shortcodes');

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));
const prefix = brand.elementPrefix;
const axeSource = createRequire(import.meta.url).resolve('axe-core');
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const origin = 'http://site.test';

const page = `---
title: Media
---

Some words before the media.

{{< figure src="/img/mill.gif" alt="The mill from the river" caption="The mill in 1910." credit="Photo: County archive" >}}

{{< image-grid >}}
{{< figure src="/img/mill.gif" alt="The wheel" caption="The wheel." >}}
{{< figure src="/img/mill.gif" alt="The race" caption="The race." >}}
{{< /image-grid >}}

{{< video src="/media/tour.mp4" title="Mill tour" captions="/media/tour.vtt" >}}
Welcome to **the mill**.
{{< /video >}}

{{< video src="https://youtu.be/abc123" title="Mill history" thumbnail="/img/mill.gif" duration="3:20" />}}

{{< gallery >}}
- src: /img/mill.gif
  alt: The mill yard
  caption: The yard.
- src: /img/mill.gif
  alt: The mill pond
{{< /gallery >}}
`;

const layout = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>{{ .Title }}</title><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/test.css"><script type="module" src="/media.js"></script></head>
<body><main><h1>{{ .Title }}</h1>{{ .Content }}</main></body>
</html>
`;

let work: string;
let out: string;
let browser: Browser | undefined;
let tab: Page;

// The page's own markup, then each component's shadow root, so a test can read what was rendered.
const shadow = (selector: string, inner: string) => tab.evaluate(([s, i]) => document.querySelector(s)?.shadowRoot?.querySelector(i)?.outerHTML ?? null, [selector, inner]);

describe.skipIf(!hasHugo)('media shortcodes', { timeout: 120000 }, () => {
  beforeAll(async () => {
    work = mkdtempSync(path.join(tmpdir(), 'media-shortcodes-'));
    const site = path.join(work, 'site');
    out = path.join(work, 'public');
    for (const dir of ['data', 'content', 'layouts/_default', 'static/img']) mkdirSync(path.join(site, dir), { recursive: true });
    cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
    cpSync(path.join(root, 'adapters/hugo/layouts/shortcodes'), path.join(site, 'layouts/shortcodes'), { recursive: true });
    writeFileSync(path.join(site, 'layouts/_default/single.html'), layout);
    writeFileSync(path.join(site, 'content/media.md'), page);
    writeFileSync(path.join(site, 'static/img/mill.gif'), Buffer.from(pixel.split(',')[1], 'base64'));
    writeFileSync(path.join(site, 'static/tokens.css'), buildTokens().css);
    // The site's own image sizing; the test image is one pixel.
    writeFileSync(path.join(site, 'static/test.css'), `img { min-width: 12rem; min-height: 8rem; } ${prefix}-image-gallery { display: block; }`);
    writeFileSync(path.join(site, 'hugo.yaml'), 'baseURL: http://site.test/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404, home, section]\n');
    execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);

    // Swiper is bundled here because no site provides it in this test.
    const modules = ['figure', 'image-grid', 'video', 'image-gallery'].map((name) => `import '${brand.npmScope}/components/${name}.ts';`).join('\n');
    await build({
      stdin: { contents: modules, resolveDir: root, loader: 'ts' },
      bundle: true, format: 'esm', target: 'es2022', alias: workspaceAliases(), logLevel: 'error',
      outfile: path.join(out, 'media.js'),
    });

    browser = await chromium.launch();
    tab = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await tab.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      let file = path.join(out, decodeURIComponent(url.pathname));
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
      if (!existsSync(file)) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file });
    });
    await tab.goto(`${origin}/media/`);
    await tab.waitForFunction((p) => ['figure', 'image-grid', 'video', 'image-gallery'].every((n) => customElements.get(`${p}-${n}`)), prefix);
  });

  afterAll(async () => {
    await browser?.close();
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it('figure: the image, its caption and credit', async () => {
    const html = readFileSync(path.join(out, 'media/index.html'), 'utf8');
    expect(html).toContain(`<${prefix}-figure src="/img/mill.gif" alt="The mill from the river" caption="The mill in 1910." credit="Photo: County archive"></${prefix}-figure>`);
    expect(await tab.evaluate((p) => document.querySelector(`${p}-figure`)!.shadowRoot!.querySelector('figcaption')!.textContent, prefix)).toBe('The mill in 1910. Photo: County archive');
  });

  it('image-grid: holds the figures written inside it', async () => {
    const alts = await tab.evaluate((p) => [...document.querySelectorAll(`${p}-image-grid > ${p}-figure`)].map((f) => f.getAttribute('alt')), prefix);
    expect(alts).toEqual(['The wheel', 'The race']);
  });

  it('video: a file with its captions track and the Markdown transcript', async () => {
    const selector = `${prefix}-video[src="/media/tour.mp4"]`;
    expect(await shadow(selector, 'track')).toContain('src="/media/tour.vtt"');
    expect(await shadow(selector, 'video')).not.toContain('autoplay');
    const transcript = await tab.evaluate((s) => document.querySelector(`${s} > [slot="transcript"]`)!.innerHTML.trim(), selector);
    expect(transcript).toBe('<p>Welcome to <strong>the mill</strong>.</p>');
  });

  it('video: an embed behind its thumbnail, titled', async () => {
    const selector = `${prefix}-video[src="https://youtu.be/abc123"]`;
    expect(await shadow(selector, 'button.poster')).toContain('3:20');
    await tab.evaluate((s) => document.querySelector(s)!.shadowRoot!.querySelector<HTMLButtonElement>('button.poster')!.click(), selector);
    expect(await shadow(selector, 'iframe')).toContain('title="Mill history"');
  });

  it('gallery: the listed images, each opening the modal', async () => {
    const alts = await tab.evaluate((p) => [...document.querySelectorAll(`${p}-image-gallery button.slide-open img`)].map((img) => img.getAttribute('alt')), prefix);
    expect(alts).toEqual(['The mill yard', 'The mill pond']);
  });

  it('the page passes axe', async () => {
    await tab.addScriptTag({ path: axeSource });
    const results = await tab.evaluate(
      () => (window as unknown as { axe: { run: (c: Document, o: object) => Promise<AxeResults> } }).axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }),
    );
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(results.passes.length).toBeGreaterThan(0);
  });
});
