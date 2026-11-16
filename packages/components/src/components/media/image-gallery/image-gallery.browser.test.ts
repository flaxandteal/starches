import { brand } from '@starches/contracts';
import { userEvent } from '@vitest/browser/context';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetPage } from '../../record/asset-page/asset-page.js';
import type { AssetRecord, ImageInput } from '../../../context/record.js';
import '../../record/asset-page/asset-page.js';
import './image-gallery.js';
import type { ImageGallery } from './image-gallery.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

type FakeSwiper = { element: HTMLElement; options: Record<string, unknown>; destroy: () => void; autoplay: { running: boolean; start: () => void; stop: () => void } };
const swipers = vi.hoisted(() => [] as FakeSwiper[]);

vi.mock('swiper/bundle', () => ({
  default: class {
    destroy = vi.fn();
    autoplay = {
      running: false,
      start: vi.fn(() => { this.autoplay.running = true; }),
      stop: vi.fn(() => { this.autoplay.running = false; }),
    };
    constructor(public element: HTMLElement, public options: Record<string, unknown>) {
      this.autoplay.running = 'autoplay' in options;
      swipers.push(this);
    }
  },
}));

const tag = `${brand.elementPrefix}-image-gallery`;
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

function images(count: number): ImageInput[] {
  return Array.from({ length: count }, (_, i) => ({ name: `i${i}.jpg`, alt: `Picture ${i}`, caption: `Caption ${i}`, previewUrl: pixel, originalUrl: `/o${i}.jpg`, type: 'image/jpeg' }));
}

async function gallery(attributes = '', list: ImageInput[] = []): Promise<ImageGallery> {
  document.body.insertAdjacentHTML('beforeend', `<${tag} ${attributes}></${tag}>`);
  const el = document.querySelector<ImageGallery>(tag)!;
  el.images = list;
  await el.updateComplete;
  return el;
}

const slides = (el: Element) => [...el.querySelectorAll('.swiper-slide img')].map((img) => img.getAttribute('alt'));

beforeEach(() => {
  swipers.length = 0;
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('image gallery', () => {
  it('renders one slide per image with its alt text and gives Swiper the element', async () => {
    const el = await gallery('', images(3));
    expect(slides(el)).toEqual(['Picture 0', 'Picture 1', 'Picture 2']);
    await vi.waitFor(() => expect(swipers).toHaveLength(1));
    expect(swipers[0].element).toBe(el);
    expect(swipers[0].options).toHaveProperty('loop', true);
    expect(el.classList.contains('loaded')).toBe(true);
    expect(el.querySelector('.slide-text')?.textContent).toBe('Picture 0');
  });

  it('shows only `count` images chosen from the list', async () => {
    const el = await gallery('count="2"', images(5));
    const shown = slides(el);
    expect(shown).toHaveLength(2);
    expect(new Set(shown).size).toBe(2);
    shown.forEach((alt) => expect(images(5).map((i) => i.alt)).toContain(alt));
  });

  it('hides itself and creates no Swiper without images', async () => {
    const el = await gallery();
    expect(el.hidden).toBe(true);
    expect(el.querySelectorAll('.swiper-slide')).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(swipers).toHaveLength(0);
  });

  it('uses the coverflow config with navigation buttons', async () => {
    const el = await gallery('config="coverflow"', images(2));
    await vi.waitFor(() => expect(swipers).toHaveLength(1));
    expect(swipers[0].options).toHaveProperty('effect', 'coverflow');
    expect(el.querySelector('.swiper-button-next')).not.toBeNull();
    expect(el.querySelector('.slide-text')).toBeNull();
  });

  it('destroys the Swiper when removed', async () => {
    const el = await gallery('', images(2));
    await vi.waitFor(() => expect(swipers).toHaveLength(1));
    el.remove();
    expect(swipers[0].destroy).toHaveBeenCalled();
  });

  it('takes its images from the asset page record over its own property', async () => {
    document.body.innerHTML = `<${brand.elementPrefix}-asset-page><${tag}></${tag}></${brand.elementPrefix}-asset-page>`;
    const page = document.querySelector<AssetPage>(`${brand.elementPrefix}-asset-page`)!;
    const el = document.querySelector<ImageGallery>(tag)!;
    el.images = images(1);
    page.record = { id: 'r', graphId: 'g', title: 'T', publicView: true, markdown: '', nodes: new Map(), images: images(3) } satisfies AssetRecord;
    await page.updateComplete;
    await el.updateComplete;
    expect(slides(el)).toHaveLength(3);
    page.record = { ...page.record, images: [] };
    await page.updateComplete;
    await el.updateComplete;
    expect(el.hidden).toBe(true);
  });

  describe('autoplay', () => {
    const toggle = (el: Element) => el.querySelector<HTMLButtonElement>('.autoplay-toggle');

    it('the hero has a control that pauses and restarts the slideshow', async () => {
      const el = await gallery('', images(3));
      await vi.waitFor(() => expect(swipers).toHaveLength(1));
      expect(swipers[0].autoplay.running).toBe(true);
      expect(toggle(el)!.textContent).toBe('Pause slideshow');
      toggle(el)!.click();
      await el.updateComplete;
      expect(swipers[0].autoplay.stop).toHaveBeenCalled();
      expect(swipers[0].autoplay.running).toBe(false);
      expect(toggle(el)!.textContent).toBe('Play slideshow');
      toggle(el)!.click();
      await el.updateComplete;
      expect(swipers[0].autoplay.running).toBe(true);
    });

    it('starts paused for a visitor who asks for reduced motion', async () => {
      const real = window.matchMedia;
      window.matchMedia = ((query: string) => ({ matches: query.includes('reduced-motion') })) as typeof window.matchMedia;
      try {
        const el = await gallery('', images(2));
        await vi.waitFor(() => expect(swipers).toHaveLength(1));
        expect(swipers[0].autoplay.running).toBe(false);
        expect(toggle(el)!.textContent).toBe('Play slideshow');
      } finally {
        window.matchMedia = real;
      }
    });

    it('coverflow does not autoplay and has no control', async () => {
      const el = await gallery('config="coverflow"', images(2));
      await vi.waitFor(() => expect(swipers).toHaveLength(1));
      expect(toggle(el)).toBeNull();
      expect(swipers[0].autoplay.start).not.toHaveBeenCalled();
    });
  });

  describe('modal', () => {
    const dialog = (el: Element) => el.querySelector(`${brand.elementPrefix}-image-modal`)?.shadowRoot?.querySelector('dialog');

    it('ships its own modal: a slide button opens it on that image, and Escape closes it', async () => {
      const el = await gallery('show-modal', images(3));
      await vi.waitFor(() => expect(swipers).toHaveLength(1));
      const opens = el.querySelectorAll<HTMLButtonElement>('.swiper-slide button.slide-open');
      expect(opens).toHaveLength(3);
      expect(document.getElementById('image-modal')).toBeNull();
      opens[1].focus();
      opens[1].click();
      await vi.waitFor(() => expect(dialog(el)!.open).toBe(true));
      expect(dialog(el)!.querySelector('figcaption')!.textContent).toBe('Caption 1');
      await userEvent.keyboard('{Escape}');
      expect(dialog(el)!.open).toBe(false);
      expect(document.activeElement).toBe(opens[1]);
    });

    it('treats show-modal="false" as off', async () => {
      const el = await gallery('show-modal="false"', images(2));
      expect(el.querySelector('button.slide-open')).toBeNull();
      expect(dialog(el)).toBeUndefined();
    });

    it('passes axe with the modal open', async () => {
      // The page's Swiper styles size real slides; the test pixel needs the same.
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('.swiper-slide img { width: 12rem; height: 8rem; }');
      document.adoptedStyleSheets = [sheet];
      try {
        const el = await gallery('show-modal config="coverflow"', images(2));
        el.querySelector<HTMLButtonElement>('button.slide-open')!.click();
        await vi.waitFor(() => expect(dialog(el)!.open).toBe(true));
        await expectNoAxeViolations(el);
      } finally {
        document.adoptedStyleSheets = [];
      }
    });
  });

  it('passes axe', async () => {
    const el = await gallery('', images(2));
    await expectNoAxeViolations(el);
  });
});
