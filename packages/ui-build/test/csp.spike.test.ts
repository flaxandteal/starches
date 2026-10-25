import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, firefox, webkit, type BrowserType } from 'playwright';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { outDir, siteFrom } from './fixtures/site.js';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:";
const card = `${brand.elementPrefix}-result-card`;
const hours = `${brand.elementPrefix}-opening-hours`;

const files = new Map<string, { type: string; body: string }>();
let server: Server;
let origin: string;

function page(body: string, scripts: string[]): string {
  const tags = scripts.map((src) => `<script type="module" src="${src}"></script>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>spike</title></head><body>${body}${tags}</body></html>`;
}

beforeAll(async () => {
  const built = await buildUi({ siteDir: siteFrom('overrides'), outDir: outDir() });
  const read = (file: string) => readFileSync(file, 'utf8');
  const create = `for (const tag of ['${card}', '${hours}']) {
  const el = document.createElement(tag);
  el.data = { title: 'Hello' };
  document.body.append(el);
}`;
  const js = 'text/javascript';
  const siteDir = siteFrom('overrides');
  mkdirSync(join(siteDir, brand.projectFolder), { recursive: true });
  writeFileSync(join(siteDir, brand.projectFolder, 'site.ts'), "document.documentElement.dataset.siteRan = 'yes'; throw new Error('site.ts failed');");
  const withSite = await buildUi({ siteDir, outDir: outDir() });
  files.set('/site-components.js', { type: js, body: read(withSite.file) });

  files.set('/components.js', { type: js, body: read(built.file) });
  files.set('/create.js', { type: js, body: create });
  const html = 'text/html';
  // The inline script inside a template must not run when the card clones the template.
  const inert = `<template data-${brand.slug}="badge"><script>window.inlineRan = true;</script></template>`;
  files.set('/templates.html', {
    type: html,
    body: page(read(built.templates) + inert, ['/components.js', '/create.js']),
  });
  files.set('/site.html', { type: html, body: page(read(withSite.templates), ['/site-components.js', '/create.js']) });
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
  it('renders page templates and their styles with no policy violation', async (ctx) => {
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

      const tab = await open('/templates.html');
      await tab.waitForFunction((t) => document.querySelector(t)?.shadowRoot?.querySelector('p'), card);
      expect(await inCard(tab, card)).toEqual({ text: 'Hello', color: 'rgb(1, 2, 3)' });
      await tab.waitForFunction((t) => document.querySelector(t)?.shadowRoot?.querySelector('p'), hours);
      expect((await inCard(tab, hours))?.text).toBe('Hello');
      expect(await tab.evaluate(() => 'inlineRan' in window)).toBe(false);
      expect(await violations(tab)).toEqual([]);

      // Proves the policy is enforced: without this, an empty violation list could mean nothing was checked.
      const inline = await open('/inline.html');
      expect(await inline.evaluate(() => 'inlineRan' in window)).toBe(false);
      expect(await violations(inline)).toContain('script-src-elem');

      // A site.ts that throws leaves the components working, and its bundle runs under the same policy.
      const site = await open('/site.html');
      await site.waitForFunction((t) => document.querySelector(t)?.shadowRoot?.querySelector('p'), card);
      expect(await site.evaluate(() => document.documentElement.dataset.siteRan)).toBe('yes');
      expect(await violations(site)).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});
