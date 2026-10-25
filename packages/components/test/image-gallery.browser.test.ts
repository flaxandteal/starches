import { brand } from '@starches/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetPage } from '../src/asset-page.js';
import type { AssetRecord, ImageInput } from '../src/context.js';
import '../src/asset-page.js';
import '../src/image-gallery.js';
import type { ImageGallery } from '../src/image-gallery.js';
import { expectNoAxeViolations } from './axe.js';

const swipers = vi.hoisted(() => [] as { element: HTMLElement; options: Record<string, unknown>; destroy: () => void }[]);

vi.mock('swiper/bundle', () => ({
  default: class {
    destroy = vi.fn();
    constructor(public element: HTMLElement, public options: Record<string, unknown>) {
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

  describe('modal', () => {
    const modal = `<div id="image-modal" style="display:none"><img id="modal-img" alt=""><video id="modal-video"></video><p id="modal-caption"></p><button id="close-modal">Close</button><button id="modal-prev">Prev</button><button id="modal-next">Next</button></div>`;

    it('opens on a slide click with its caption and closes on Escape', async () => {
      document.body.insertAdjacentHTML('beforeend', modal);
      const el = await gallery('show-modal', images(3));
      await vi.waitFor(() => expect(swipers).toHaveLength(1));
      el.querySelectorAll<HTMLImageElement>('.swiper-slide img')[1].click();
      const dialog = document.getElementById('image-modal')!;
      expect(dialog.style.display).toBe('flex');
      expect(document.getElementById('modal-caption')!.textContent).toBe('Caption 1');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(dialog.style.display).toBe('none');
    });

    it('treats show-modal="false" as off', async () => {
      document.body.insertAdjacentHTML('beforeend', modal);
      const el = await gallery('show-modal="false"', images(2));
      await vi.waitFor(() => expect(swipers).toHaveLength(1));
      el.querySelector<HTMLImageElement>('.swiper-slide img')!.click();
      expect(document.getElementById('image-modal')!.style.display).toBe('none');
    });

    it('does not touch the modal without show-modal', async () => {
      document.body.insertAdjacentHTML('beforeend', modal);
      const el = await gallery('', images(2));
      await vi.waitFor(() => expect(swipers).toHaveLength(1));
      el.querySelector<HTMLImageElement>('.swiper-slide img')!.click();
      expect(document.getElementById('image-modal')!.style.display).toBe('none');
    });
  });

  it('passes axe', async () => {
    const el = await gallery('', images(2));
    await expectNoAxeViolations(el);
  });
});
