// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { brand, eventName } from '@starches/contracts';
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
  zoomOutAdds?: boolean;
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

const resultCount = (page: Page) => () => page.locator('#result-count [role="status"]').innerText();

type Selection = { selected: string[]; inView: boolean; cards: number; glow: number; moving: boolean; log: (string | null)[] };

/** Records every `select` the site instance publishes, so a test can see the selection was never cleared mid-flight. */
async function watchSelect(page: Page) {
  await page.evaluate((type) => {
    const w = window as unknown as { selects: (string | null)[] };
    w.selects = [];
    // The instance is module state in the page bundle; its events still pass through dispatchEvent.
    const dispatch = EventTarget.prototype.dispatchEvent;
    EventTarget.prototype.dispatchEvent = function (event) {
      if (event.type === type) w.selects.push((event as CustomEvent<string | null>).detail);
      return dispatch.call(this, event);
    };
  }, eventName('select'));
}

/** The selected cards, whether the first is inside the list's scrolling box and the window, and the marker glow. */
function selection(page: Page): Promise<Selection> {
  return page.evaluate((prefix) => {
    const w = window as unknown as MapWindow & { selects: (string | null)[] };
    const list = document.querySelector(`#results ${prefix}-result-list`)!;
    const root = list.shadowRoot!;
    const items = [...root.querySelectorAll<HTMLElement>('li:not([data-leaving])')];
    const selected = items.filter((li) => li.getAttribute('aria-current') === 'true');
    const within = (rect: DOMRect, box: { top: number; bottom: number }) => rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
    let inView = false;
    if (selected[0]) {
      const rect = selected[0].getBoundingClientRect();
      inView = within(rect, { top: 0, bottom: window.innerHeight });
      for (let node: Element | null = list; node && node !== document.body; node = node.parentElement ?? ((node.getRootNode() as ShadowRoot).host ?? null)) {
        const overflow = getComputedStyle(node).overflowY;
        if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
          inView = inView && within(rect, node.getBoundingClientRect());
          break;
        }
      }
    }
    return {
      selected: selected.map((li) => li.dataset.id!),
      inView,
      cards: items.length,
      glow: w.map.querySourceFeatures('assets-selected').length,
      moving: w.map.isMoving(),
      log: w.selects,
    };
  }, brand.elementPrefix);
}

const settled = (page: Page) => expect.poll(async () => (await selection(page)).moving, { timeout: 30000 }).toBe(false);

/** A rendered marker's pin on screen (it sits above its coordinate), away from the edges and any open popup, skipping `not`. */
async function marker(page: Page, not?: string) {
  return page.evaluate((skip) => {
    const map = (window as unknown as MapWindow).map;
    const box = map.getCanvas().getBoundingClientRect();
    const popups = [...document.querySelectorAll('.maplibregl-popup')].map((el) => el.getBoundingClientRect());
    const covered = (x: number, y: number) => popups.some((r) => x > r.left - 20 && x < r.right + 20 && y > r.top - 20 && y < r.bottom + 20);
    for (const feature of map.queryRenderedFeatures({ layers: ['assets'] })) {
      const point = map.project((feature.geometry as GeoJSON.Point).coordinates as [number, number]);
      const pin = { x: point.x, y: point.y - 15 };
      const inside = pin.x > 40 && pin.x < box.width - 40 && pin.y > 60 && pin.y < box.height - 40;
      if (feature.properties.hash !== skip && inside && !covered(box.left + pin.x, box.top + pin.y)) return pin;
    }
    return undefined;
  }, not);
}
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

  it('keeps a card selected and in view from View on map through zooming out, and clears it when the record leaves the map', async () => {
    const { page } = await openPage(c.search);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.results);
    await watchSelect(page);
    // A card well down the list, so the order after landing (file order, not ranking) moves it.
    const id = await page.evaluate((prefix) => {
      const items = document.querySelector(`#results ${prefix}-result-list`)!.shadowRoot!.querySelectorAll<HTMLElement>('li');
      const item = items[Math.min(40, items.length - 1)];
      item.scrollIntoView({ block: 'center' });
      return item.dataset.id!;
    }, brand.elementPrefix);
    const button = page.locator(`li[data-id="${id}"] a.view-button`);
    await button.waitFor({ timeout: 30000 });

    await button.click();
    await settled(page);
    await expect.poll(() => page.locator('.maplibregl-popup').count(), { timeout: 15000 }).toBeGreaterThan(0);
    await expect.poll(() => selection(page), { timeout: 30000 }).toMatchObject({ selected: [id], inView: true });
    await expect.poll(async () => (await selection(page)).glow, { timeout: 15000 }).toBeGreaterThan(0);
    const landed = await selection(page);
    expect(landed.log).toEqual([id]);

    let cards = landed.cards;
    for (let step = 0; step < 2; step++) {
      await page.evaluate(() => (window as unknown as MapWindow).map.zoomTo((window as unknown as MapWindow).map.getZoom() - 1, { duration: 300 }));
      await settled(page);
      await expect.poll(() => selection(page), { timeout: 30000 }).toMatchObject({ selected: [id], inView: true });
      const now = await selection(page);
      expect(now.cards).toBeGreaterThanOrEqual(cards);
      cards = now.cards;
    }
    if (c.zoomOutAdds) expect(cards).toBeGreaterThan(landed.cards);
    expect((await selection(page)).log).toEqual([id]);

    await page.evaluate(() => {
      const map = (window as unknown as MapWindow).map;
      const bounds = map.getBounds();
      map.panBy([map.getCanvas().clientWidth * 3, 0], { duration: 300 });
      return bounds;
    });
    await settled(page);
    await expect.poll(() => selection(page), { timeout: 30000 }).toMatchObject({ selected: [], glow: 0 });
    expect((await selection(page)).log).toEqual([id, null]);
  });

  it('selects the card of a clicked marker, moves the selection to another marker, and clears it when the popup closes', async () => {
    const { page } = await openPage(c.search);
    await expect.poll(resultCount(page), { timeout: 30000 }).toBe(c.results);
    await watchSelect(page);
    await expect.poll(() => marker(page), { timeout: 30000 }).toBeDefined();

    const first = (await marker(page))!;
    await canvas(page).click({ position: { x: first.x, y: first.y } });
    await settled(page);
    await expect.poll(async () => (await selection(page)).log.length, { timeout: 15000 }).toBeGreaterThan(0);
    const firstHash = (await selection(page)).log.at(-1)!;
    await expect.poll(() => selection(page), { timeout: 30000 }).toMatchObject({ selected: [firstHash], inView: true });
    await expect.poll(async () => (await selection(page)).glow, { timeout: 15000 }).toBeGreaterThan(0);

    const second = await marker(page, firstHash);
    expect(second).toBeDefined();
    await canvas(page).click({ position: { x: second!.x, y: second!.y } });
    await settled(page);
    await expect.poll(async () => (await selection(page)).log.at(-1), { timeout: 15000 }).not.toBe(firstHash);
    const secondHash = (await selection(page)).log.at(-1)!;
    expect(secondHash).not.toBeNull();
    await expect.poll(() => selection(page), { timeout: 30000 }).toMatchObject({ selected: [secondHash], inView: true });

    // Escape is the popup's own close (the keyboard route); MapLibre fires the same close for its button.
    await page.keyboard.press('Escape');
    expect(await page.locator('.maplibregl-popup').count()).toBe(0);
    await expect.poll(() => selection(page), { timeout: 30000 }).toMatchObject({ selected: [], glow: 0 });
    expect((await selection(page)).log.at(-1)).toBeNull();
  });
});
