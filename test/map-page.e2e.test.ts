// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import cases from './map-page-cases.json';

// Drives an already-served map page; set MAP_PAGE_URL (the page) and MAP_PAGE_CASE (quartz or demo).
const baseUrl = process.env.MAP_PAGE_URL;
const caseName = (process.env.MAP_PAGE_CASE ?? 'quartz') as keyof typeof cases;
const c = cases[caseName] as {
  search: string;
  results: string;
  basemap: { request?: string; noRequest?: string; source: string };
  polygon?: unknown;
  polygonResults?: string;
  box?: number[][];
  boxResults?: string;
};

type MapWindow = { map: import('maplibre-gl').Map };

let browser: Browser;

async function openPage(query: string): Promise<{ page: Page; requests: string[] }> {
  const requests: string[] = [];
  const page = await browser.newPage({ viewport: { width: 1400, height: 1800 } });
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(new URL(query, baseUrl).href);
  return { page, requests };
}

const resultCount = (page: Page) => () => page.locator('#result-count').innerText();
const canvas = (page: Page) => page.locator('.maplibregl-canvas');

describe.skipIf(!baseUrl)(`map page (${caseName})`, { timeout: 90000 }, () => {
  beforeAll(async () => {
    browser = await chromium.launch({
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    });
  });
  afterAll(() => browser.close());

  it('searches and shows the result count', async () => {
    const { page } = await openPage(c.search);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.results);
  });

  it.skipIf(!c.polygon)('filters by a bookmarked selectionPolygon', async () => {
    const polygon = encodeURIComponent(JSON.stringify(c.polygon));
    const { page } = await openPage(`${c.search}&selectionPolygon=${polygon}`);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.polygonResults);
  });

  it.skipIf(!c.box)('narrows results to the map area and puts it in geoBounds', async () => {
    const polygon = encodeURIComponent(JSON.stringify(c.polygon));
    const { page } = await openPage(`${c.search}&selectionPolygon=${polygon}`);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.polygonResults);
    await page.evaluate((box) => (window as unknown as MapWindow).map.fitBounds(box as [[number, number], [number, number]], { animate: false }), c.box);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.boxResults);
    expect(page.url()).toContain('geoBounds=');
  });

  it('loads the basemap', async () => {
    const { page, requests } = await openPage(c.search);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.results);
    const sources = await page.evaluate(() => Object.keys((window as unknown as MapWindow).map.getStyle().sources));
    expect(sources).toContain(c.basemap.source);
    const layers = await page.evaluate(
      (source) => (window as unknown as MapWindow).map.getStyle().layers.filter((l) => 'source' in l && l.source === source).length,
      c.basemap.source
    );
    expect(layers).toBeGreaterThan(0);
    if (c.basemap.request) expect(requests.some((url) => url.includes(c.basemap.request!))).toBe(true);
    if (c.basemap.noRequest) expect(requests.some((url) => url.includes(c.basemap.noRequest!))).toBe(false);
  });

  it('draws markers and opens a popup with a title and a link', async () => {
    const { page } = await openPage(c.search);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.results);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as MapWindow).map.queryRenderedFeatures({ layers: ['assets'] }).length), { timeout: 30000 })
      .toBeGreaterThan(0);
    const point = await page.evaluate(() => {
      const map = (window as unknown as MapWindow).map;
      const feature = map.queryRenderedFeatures({ layers: ['assets'] })[0];
      return map.project((feature.geometry as GeoJSON.Point).coordinates as [number, number]);
    });
    // The marker pin sits above its coordinate
    await canvas(page).click({ position: { x: point.x, y: point.y - 15 } });
    const popup = page.locator('.maplibregl-popup');
    const link = popup.locator('a[href*="slug="]').first();
    await expect.poll(() => link.isVisible(), { timeout: 15000 }).toBe(true);
    expect((await popup.innerText()).trim().length).toBeGreaterThan(0);
  });

  it('draws a polygon and writes selectionPolygon to the URL', async () => {
    const { page } = await openPage(c.search);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.results);
    const button = page.getByRole('button', { name: 'Draw selection polygon' });
    await button.click();
    await expect.poll(() => button.getAttribute('aria-pressed')).toBe('true');
    const size = (await canvas(page).boundingBox())!;
    const at = (fx: number, fy: number): [number, number] => [size.x + size.width * fx, size.y + size.height * fy];
    // Draw needs a mouse move before each click, and a second click on the last corner finishes the polygon
    const click = async (point: [number, number]) => {
      await page.mouse.move(...point, { steps: 5 });
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(300);
    };
    for (const [fx, fy] of [[0.2, 0.2], [0.8, 0.2], [0.8, 0.6], [0.2, 0.6], [0.2, 0.6]]) await click(at(fx, fy));
    await expect.poll(() => new URL(page.url()).searchParams.get('selectionPolygon') ?? '', { timeout: 30000 }).toContain('Polygon');
  });
});
