// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { brand } from '@starches/contracts';
import { buildSite, missingForSite, serve } from '../packages/cli/test/e2e-site';

const PAGES = ['', '?searchTerm=Quill', 'asset/?slug=PLACE_PUBLIC_quill-chapel-45c962', 'asset-list/?model=Place'];

const reason = missingForSite();
if (reason && process.env.SITE_E2E_REQUIRED) throw new Error(`site chrome test cannot run in CI: ${reason}`);

describe.skipIf(reason !== null && !process.env.SITE_E2E_REQUIRED)('a fresh init site', { timeout: 120000 }, () => {
  let base: string;
  let close: (() => Promise<void>) | undefined;
  let browser: Browser;

  beforeAll(async () => {
    const site = await serve(await buildSite());
    base = site.url;
    close = site.close;
    browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  }, 600000);
  afterAll(async () => {
    await browser?.close();
    await close?.();
  });

  for (const path of PAGES) {
    it(`/${path} has the skip link, the site header, one main and the footer`, async () => {
      const page = await browser.newPage();
      await page.goto(base + path);
      const header = page.locator(`${brand.elementPrefix}-site-header header`);
      await header.waitFor();
      expect(await header.locator('a[part="home"]').innerText()).toBe('My New Hugo Site');
      expect(await page.locator('main#main').count()).toBe(1);
      expect(await page.locator(`${brand.elementPrefix}-site-footer footer ${brand.elementPrefix}-credit`).count()).toBe(1);
      await page.keyboard.press('Tab');
      const skip = page.locator(`${brand.elementPrefix}-skip-link a`);
      expect(await skip.evaluate((a) => a.matches(':focus'))).toBe(true);
      await page.keyboard.press('Enter');
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
      await page.close();
    });
  }

  it('has the name and Home in the top row, and the register heading with the search below', async () => {
    const page = await browser.newPage();
    await page.goto(base);
    const header = page.locator(`${brand.elementPrefix}-site-header`);
    await page.locator(`${brand.elementPrefix}-search-input input`).waitFor();
    expect(await header.locator('div[part="top"] nav a').allInnerTexts()).toEqual(['Home']);
    expect(await header.locator('div[part="lower"] h1').innerText()).toBe('Heritage register');
    expect(await page.locator(`${brand.elementPrefix}-site-header > [slot="search"] #search ${brand.elementPrefix}-search-input input`).count()).toBe(1);
    expect(await page.locator('#search-column #search').count()).toBe(0);
    expect(await page.locator('#search-column #results').count()).toBe(1);
    await page.close();
  });

  it('searches from the header as the visitor types, and keeps the term in the URL', async () => {
    const page = await browser.newPage();
    await page.goto(base);
    await page.locator(`#search ${brand.elementPrefix}-search-input input`).fill('Quill');
    await page.locator('#result-count [role="status"]', { hasText: 'Showing' }).waitFor();
    expect(await page.locator('#result-count [role="status"]').innerText()).toMatch(/Showing all 4/);
    await page.waitForFunction(() => new URL(location.href).searchParams.get('searchTerm') === 'Quill');
    await page.close();
  });

  it('searches the map page from the header form on an asset page, and goes back to it', async () => {
    const page = await browser.newPage();
    await page.goto(base + 'asset/?slug=PLACE_PUBLIC_quill-chapel-45c962');
    const header = page.locator(`${brand.elementPrefix}-site-header`);
    expect(await header.locator('div[part="lower"] p[part="heading"] a').getAttribute('href')).toBe('/');
    await header.locator('form[role="search"] input').fill('Quill');
    await header.locator('form[role="search"] input').press('Enter');
    await page.locator('#result-count [role="status"]', { hasText: 'Showing' }).waitFor();
    expect(new URL(page.url()).searchParams.get('searchTerm')).toBe('Quill');
    expect(await page.locator(`#search ${brand.elementPrefix}-search-input input`).inputValue()).toBe('Quill');
    await page.goBack();
    await page.waitForURL(/asset\//);
    await page.close();
  });
});
