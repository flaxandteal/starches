// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, firefox, webkit, type Browser, type BrowserType, type Page } from 'playwright';
import type { AxeResults } from 'axe-core';
import { brand } from '@starches/contracts';
import { buildSite, missingForSite, serve } from './e2e-site';

const BASELINE = join(__dirname, 'axe-baseline.json');
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
const axeSource = createRequire(import.meta.url).resolve('axe-core');

type Entry = { page: string; rule: string; selector: string; wcag: string };
const key = (e: Pick<Entry, 'page' | 'rule' | 'selector'>) => `${e.page} | ${e.rule} | ${e.selector}`;

const PAGES: Record<string, { path: string; ready: (page: Page) => Promise<unknown> }> = {
  'search-home': { path: '', ready: page => page.locator('.pagefind-modular-input').waitFor() },
  'map-after-search': {
    path: '?searchTerm=Quill',
    ready: async page => {
      await page.waitForFunction(() => /Showing/.test(document.querySelector('#result-count')?.textContent ?? ''));
      await page.waitForFunction(tag => !!document.querySelector(`${tag}-result-list`)?.shadowRoot?.querySelector(`${tag}-result-card`), brand.slug);
    }
  },
  asset: {
    path: 'asset/?slug=PLACE_PUBLIC_quill-chapel-45c962',
    ready: page => page.waitForFunction(() => !!(document.querySelector('#asset-title') as HTMLElement & { heading?: string })?.heading)
  },
  'asset-list': { path: 'asset-list/?model=Place', ready: page => page.locator('#asset-overview a').first().waitFor() },
  'graph-detail': { path: 'graph/', ready: page => page.waitForFunction(() => document.querySelectorAll('#graph-selector option').length > 1) }
};

const BROWSERS: Record<string, BrowserType> = { chromium, firefox, webkit };
const LAUNCH_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const baseline: Entry[] = JSON.parse(readFileSync(BASELINE, 'utf8'));
const update = process.env.UPDATE_AXE_BASELINE === '1';
// Every violation seen, across the browsers that ran, for the stale-entry check at the end.
const seen = new Map<string, Entry>();

const wcagOf = (tags: string[]) => tags.filter(t => /^wcag\d{3,}$/.test(t)).map(t => t.slice(4).split('').join('.')).join(', ');

// Row positions and Pagefind hashes change from build to build, so they stay out of the baseline key; the element prefix is the brand's.
const stable = (selector: string) => selector.replaceAll(brand.slug, '{brand}').replace(/:nth-child\(\d+\)/g, '').replace(/\[data-id="[^"]*"\]/g, '[data-id]');

async function violationsOn(page: Page, pageName: string): Promise<Entry[]> {
  // Cards slide in; axe reads the half-faded colours if it runs mid-animation.
  await page.evaluate(() => {
    const roots: (Document | ShadowRoot)[] = [document];
    for (const root of roots) {
      root.querySelectorAll('*').forEach(el => el.shadowRoot && roots.push(el.shadowRoot));
    }
    return Promise.all(roots.flatMap(root => root.getAnimations().map(a => a.finished)));
  });
  await page.addScriptTag({ path: axeSource });
  const results = await page.evaluate(
    tags => (window as unknown as { axe: { run: (c: Document, o: object) => Promise<AxeResults> } }).axe.run(document, { runOnly: { type: 'tag', values: tags } }),
    WCAG_TAGS
  );
  const found = results.violations.flatMap(v =>
    v.nodes.map(n => ({ page: pageName, rule: v.id, selector: stable(n.target.join(' ')), wcag: wcagOf(v.tags) }))
  );
  return [...new Map(found.map(e => [key(e), e])).values()];
}

const reason = missingForSite();
// The job that builds the native module sets this; the verify job has no native module, so it skips.
const required = !!process.env.SITE_E2E_REQUIRED;
const skip = reason !== null && !required;
if (reason && required) throw new Error(`site end-to-end test cannot run in CI: ${reason}`);

describe.skipIf(skip)('built site, axe and keyboard', { timeout: 120000 }, () => {
  let base: string;
  let close: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    const site = await serve(await buildSite());
    base = site.url;
    close = site.close;
  }, 600000);
  afterAll(() => close?.());

  for (const [browserName, type] of Object.entries(BROWSERS)) {
    describe(browserName, () => {
      let page: Page;
      let browser: Browser | undefined;

      // A browser the machine cannot run is skipped locally; the site job installs all three, so there it fails.
      beforeAll(async () => {
        try {
          browser = await type.launch(browserName === 'chromium' ? { args: LAUNCH_ARGS } : {});
        } catch (error) {
          if (required) throw error;
          return;
        }
        page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      });
      afterAll(() => browser?.close());

      for (const [name, def] of Object.entries(PAGES)) {
        it(`axe: ${name} has only baselined violations`, async ctx => {
          if (!browser) return ctx.skip();
          await page.goto(base + def.path);
          await def.ready(page);
          const found = await violationsOn(page, name);
          found.forEach(e => seen.set(key(e), e));
          const known = new Set(baseline.map(key));
          const fresh = found.filter(e => !known.has(key(e)));
          if (update) return;
          expect(fresh.map(e => `${key(e)} (WCAG ${e.wcag})`)).toEqual([]);
        });
      }

      it('keyboard: map page reaches search, a result and a map control; focus is visible and never stuck', async ctx => {
        if (!browser) return ctx.skip();
        await page.goto(`${base}?searchTerm=Quill`);
        await PAGES['map-after-search'].ready(page);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        const visited: { id: string; tag: string; inResults: boolean; inMap: boolean; visible: boolean; viewport: boolean }[] = [];
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press('Tab');
          visited.push(await page.evaluate(() => {
            let el = document.activeElement as HTMLElement;
            while (el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
            const hosts: string[] = [];
            for (let node: Node | null = el; node; node = node instanceof ShadowRoot ? node.host : node.parentNode) {
              if (node instanceof Element) hosts.push(node.localName + (node.className ? '.' + node.className : ''));
            }
            const path = hosts.join(' < ');
            const look = () => {
              const style = getComputedStyle(el);
              return [style.outlineStyle, style.outlineWidth, style.outlineColor, style.boxShadow].join(' ');
            };
            const focused = look();
            el.blur();
            const unfocused = look();
            el.focus();
            const rect = el.getBoundingClientRect();
            return {
              id: `${path.slice(0, 120)} ${el.textContent?.trim().slice(0, 20)}`,
              tag: el.tagName,
              inResults: el.tagName === 'A' && /-result-card/.test(path),
              inMap: /maplibregl-ctrl/.test(path),
              visible: focused !== unfocused,
              viewport: rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth
            };
          }));
        }
        const order = (pred: (v: (typeof visited)[number]) => boolean) => visited.findIndex(pred);
        const search = order(v => v.tag === 'INPUT');
        const result = order(v => v.inResults);
        const control = order(v => v.inMap);
        expect(search, 'search input reached').toBeGreaterThanOrEqual(0);
        expect(result, 'result link reached').toBeGreaterThan(search);
        expect(control, 'map control reached after the result').toBeGreaterThan(result);
        const ids = visited.map(v => v.id);
        expect(new Set(ids).size, 'focus visits several elements').toBeGreaterThan(2);
        expect(new Set(ids).size, 'focus comes back round').toBeLessThan(ids.length);
        // Leaving the page lands on the body, possibly several presses running; a trap repeats one element.
        // Past the last tab stop headless Firefox keeps focus where it is (a browser would move to its own toolbar), so a run at the very end is allowed; a run anywhere earlier is a trap.
        let end = ids.length;
        while (end > 1 && ids[end - 1] === ids[end - 2]) end--;
        const interior = ids.slice(0, end);
        const trapped = interior.some((id, i) => i >= 4 && interior.slice(i - 4, i + 1).every(other => other === id));
        expect(trapped, 'focus is trapped on one element').toBe(false);
        expect(visited.filter(v => v.tag !== 'BODY' && !v.visible).map(v => v.id), 'focus indicator').toEqual([]);
        expect(visited.filter(v => v.tag !== 'BODY' && !v.viewport).map(v => v.id), 'focused element in view').toEqual([]);
      });
    });
  }

  it('baseline lists no violation that no longer occurs', () => {
    if (update) {
      const merged = [...seen.values()].sort((a, b) => key(a).localeCompare(key(b)));
      writeFileSync(BASELINE, JSON.stringify(merged, null, 2) + '\n');
      return;
    }
    expect(baseline.map(key).filter(k => !seen.has(k))).toEqual([]);
  });
});
