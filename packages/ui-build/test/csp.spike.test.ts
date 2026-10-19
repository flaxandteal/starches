import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';
import { chromium, firefox, webkit, type BrowserType } from 'playwright';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { outDir, siteFrom } from './fixtures/site.js';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:";
const card = `${brand.elementPrefix}-result-card`;
const hours = `${brand.elementPrefix}-opening-hours`;
const packageDir = new URL('..', import.meta.url).pathname;

const files = new Map<string, { type: string; body: string }>();
let server: Server;
let origin: string;

function page(body: string, scripts: string[]): string {
  const tags = scripts.map((src) => `<script type="module" src="${src}"></script>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>spike</title></head><body>${body}${tags}</body></html>`;
}

beforeAll(async () => {
  const overridden = await buildUi({ siteDir: siteFrom('overrides'), outDir: outDir() });
  const plain = await buildUi({ siteDir: siteFrom(), outDir: outDir() });
  const read = (file: string) => readFileSync(file, 'utf8');
  const href = await build({
    stdin: {
      contents: `import { registerOverride } from '@starches/components';
registerOverride('result-card', { html: '<p data-field="title">HREF-MARKER</p>', href: '/href.css' });`,
      resolveDir: packageDir,
    },
    bundle: true,
    format: 'esm',
    write: false,
  });
  const create = `for (const tag of ['${card}', '${hours}']) {
  if (!customElements.get(tag)) continue;
  const el = document.createElement(tag);
  el.data = { title: 'Hello' };
  document.body.append(el);
}`;
  const js = 'text/javascript';
  files.set('/overrides.js', { type: js, body: read(overridden.file) });
  files.set('/plain.js', { type: js, body: read(plain.file) });
  files.set('/href.js', { type: js, body: href.outputFiles[0].text });
  files.set('/create.js', { type: js, body: create });
  files.set('/href.css', { type: 'text/css', body: 'p { color: rgb(4, 5, 6); }' });
  const html = 'text/html';
  files.set('/override.html', { type: html, body: page('', ['/overrides.js', '/create.js']) });
  files.set('/template.html', {
    type: html,
    body: page(`<template data-${brand.slug}="result-card"><p data-field="title">TEMPLATE-MARKER</p></template>`, ['/plain.js', '/create.js']),
  });
  files.set('/href.html', { type: html, body: page('', ['/href.js', '/create.js']) });
  files.set('/inline.html', { type: html, body: page('<script>window.inlineRan = true;</script>', []) });

  server = createServer((req, res) => {
    const file = files.get(req.url ?? '');
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': file.type, 'content-security-policy': CSP }).end(file.body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(() => server.close());

const engines: [string, BrowserType][] = [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
];

describe.each(engines)('strict CSP in %s', (_name, type) => {
  it('renders overrides by every mechanism with no policy violation', async (ctx) => {
    let browser;
    try {
      browser = await type.launch();
    } catch (error) {
      if (process.env.CI) throw error;
      ctx.skip();
      return;
    }
    try {
      const open = async (path: string) => {
        const tab = await browser.newPage();
        await tab.addInitScript(() => {
          (window as unknown as { violations: string[] }).violations = [];
          document.addEventListener('securitypolicyviolation', (e) =>
            (window as unknown as { violations: string[] }).violations.push(e.violatedDirective),
          );
        });
        await tab.goto(origin + path);
        return tab;
      };
      const violations = (tab: Awaited<ReturnType<typeof open>>) =>
        tab.evaluate(() => (window as unknown as { violations: string[] }).violations);
      const inCard = (tab: Awaited<ReturnType<typeof open>>, tag: string) =>
        tab.evaluate((t) => {
          const p = document.querySelector(t)?.shadowRoot?.querySelector('p');
          return p ? { text: p.textContent, color: getComputedStyle(p).color } : null;
        }, tag);

      const override = await open('/override.html');
      await override.waitForFunction((t) => document.querySelector(t)?.shadowRoot?.querySelector('p'), card);
      expect(await inCard(override, card)).toEqual({ text: 'Hello', color: 'rgb(1, 2, 3)' });
      await override.waitForFunction((t) => document.querySelector(t)?.shadowRoot?.querySelector('p'), hours);
      expect((await inCard(override, hours))?.text).toBe('Hello');
      expect(await violations(override)).toEqual([]);

      const template = await open('/template.html');
      await template.waitForFunction((t) => document.querySelector(t)?.shadowRoot?.querySelector('p'), card);
      expect((await inCard(template, card))?.text).toBe('Hello');
      expect(await violations(template)).toEqual([]);

      const linked = await open('/href.html');
      await linked.waitForFunction((t) => {
        const p = document.querySelector(t)?.shadowRoot?.querySelector('p');
        return p && getComputedStyle(p).color === 'rgb(4, 5, 6)';
      }, card);
      expect((await inCard(linked, card))?.text).toBe('Hello');
      expect(await violations(linked)).toEqual([]);

      // Proves the policy is enforced: without this, an empty violation list could mean nothing was checked.
      const inline = await open('/inline.html');
      expect(await inline.evaluate(() => 'inlineRan' in window)).toBe(false);
      expect(await violations(inline)).toContain('script-src-elem');
    } finally {
      await browser.close();
    }
  });
});
