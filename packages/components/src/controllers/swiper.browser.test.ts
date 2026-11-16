import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../components/media/image-gallery/image-gallery.js';
import type { ImageGallery } from '../components/media/image-gallery/image-gallery.js';
import { autoplays } from './swiper.js';

const swipers = vi.hoisted(() => [] as { destroyed: boolean }[]);

vi.mock('swiper/bundle', () => ({
  default: class {
    destroyed = false;
    autoplay = { running: true, start: () => undefined, stop: () => undefined };
    constructor() {
      swipers.push(this);
    }
    destroy() {
      this.destroyed = true;
    }
  },
}));

const tag = `${brand.elementPrefix}-image-gallery`;

async function gallery(previewUrl: string): Promise<ImageGallery> {
  const el = document.createElement(tag) as ImageGallery;
  el.images = [{ name: 'a.jpg', alt: 'A', caption: '', previewUrl }];
  document.body.append(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  swipers.length = 0;
});

describe('swiper controller', () => {
  it('waits for the first image, and creates the Swiper even when it fails to load', async () => {
    const el = await gallery('/missing-image.jpg');
    expect(swipers).toHaveLength(0);
    await vi.waitFor(() => expect(swipers).toHaveLength(1), { timeout: 10000 });
    expect(el.classList.contains('loaded')).toBe(true);
  });

  it('builds a new Swiper for new images, destroying the old one', async () => {
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    const el = await gallery(pixel);
    await vi.waitFor(() => expect(swipers).toHaveLength(1), { timeout: 10000 });
    el.images = [{ name: 'b.jpg', alt: 'B', caption: '', previewUrl: pixel }];
    await vi.waitFor(() => expect(swipers).toHaveLength(2), { timeout: 10000 });
    expect(swipers.map((swiper) => swiper.destroyed)).toEqual([true, false]);
  });

  it('knows which configs advance by themselves', () => {
    expect(autoplays('hero')).toBe(true);
    expect(autoplays('coverflow')).toBe(false);
    expect(autoplays('unknown')).toBe(false);
  });
});
