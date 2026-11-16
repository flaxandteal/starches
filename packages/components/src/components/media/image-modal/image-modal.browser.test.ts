import { brand } from '@starches/contracts';
import { userEvent } from '@vitest/browser/context';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImageInput } from '../../../context/record.js';
import './image-modal.js';
import type { ImageModal } from './image-modal.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-image-modal`;
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

function images(count: number): ImageInput[] {
  return Array.from({ length: count }, (_, i) => ({ name: `i${i}.jpg`, alt: `Picture ${i}`, caption: `Caption ${i}`, previewUrl: pixel, originalUrl: `/o${i}.jpg`, type: 'image/jpeg' }));
}

async function modal(list: ImageInput[]): Promise<{ el: ImageModal; opener: HTMLButtonElement }> {
  document.body.insertAdjacentHTML('beforeend', `<button id="opener">Open</button><${tag}></${tag}>`);
  const el = document.querySelector<ImageModal>(tag)!;
  el.images = list;
  await el.updateComplete;
  const opener = document.querySelector<HTMLButtonElement>('#opener')!;
  opener.focus();
  return { el, opener };
}

const dialog = (el: ImageModal) => el.shadowRoot!.querySelector('dialog')!;
const caption = (el: ImageModal) => el.shadowRoot!.querySelector('figcaption')!;
const button = (el: ImageModal, part: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;

// The focused element inside the modal's shadow root, or the document's.
const focused = (el: ImageModal) => el.shadowRoot!.activeElement ?? document.activeElement;

afterEach(() => {
  document.body.replaceChildren();
});

describe('image modal', () => {
  it('opens on the given image, names the dialog by its caption and announces caption changes', async () => {
    const { el } = await modal(images(3));
    await el.show(1);
    expect(dialog(el).open).toBe(true);
    expect(el.shadowRoot!.querySelector('img')!.alt).toBe('Picture 1');
    expect(caption(el).textContent).toBe('Caption 1');
    expect(dialog(el).getAttribute('aria-labelledby')).toBe(caption(el).id);
    expect(caption(el).getAttribute('aria-live')).toBe('polite');
  });

  it('steps with previous and next, wrapping round, and with the arrow keys', async () => {
    const { el } = await modal(images(3));
    await el.show(0);
    button(el, 'previous').click();
    await el.updateComplete;
    expect(caption(el).textContent).toBe('Caption 2');
    button(el, 'next').click();
    await el.updateComplete;
    expect(caption(el).textContent).toBe('Caption 0');
    await userEvent.keyboard('{ArrowRight}');
    await el.updateComplete;
    expect(caption(el).textContent).toBe('Caption 1');
  });

  it('closes on Escape and returns focus to the opener', async () => {
    const { el, opener } = await modal(images(2));
    await el.show(0);
    expect(focused(el)).not.toBe(opener);
    await userEvent.keyboard('{Escape}');
    expect(dialog(el).open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('keeps Tab off the rest of the page while it is open', async () => {
    const { el } = await modal(images(2));
    document.body.insertAdjacentHTML('beforeend', '<a href="#after">After</a>');
    await el.show(0);
    const visited: string[] = [];
    for (let i = 0; i < 10; i++) {
      await userEvent.tab();
      // Past the last control the browser's own toolbar takes focus, which leaves the body active.
      const inside = el.shadowRoot!.activeElement?.textContent;
      visited.push(inside ?? (document.activeElement === document.body ? 'browser' : `page: ${document.activeElement?.textContent}`));
    }
    expect(new Set(visited)).toEqual(new Set(['Previous', 'Next', 'Download original', 'Download reduced image', 'Close', 'browser']));
  });

  it('closes with the close button', async () => {
    const { el, opener } = await modal(images(1));
    await el.show(0);
    button(el, 'close').click();
    expect(dialog(el).open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('offers both downloads for an image and hides previous and next for a single image', async () => {
    const { el } = await modal(images(1));
    await el.show(0);
    const downloads = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="download"]')];
    expect(downloads.map((b) => b.textContent)).toEqual(['Download original', 'Download reduced image']);
    expect(button(el, 'previous')).toBeNull();
    const fetched = vi.spyOn(window, 'fetch').mockRejectedValue(new Error('offline'));
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    vi.spyOn(console, 'error').mockReturnValue();
    try {
      downloads[0].click();
      await vi.waitFor(() => expect(opened).toHaveBeenCalledWith('/o0.jpg', '_blank'));
      expect(fetched).toHaveBeenCalledWith('/o0.jpg');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('saves the download under the file name from its address', async () => {
    const { el } = await modal(images(1));
    await el.show(0);
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(new Blob(['x'])));
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    try {
      button(el, 'download').click();
      await vi.waitFor(() => expect(saved).toEqual(['o0.jpg']));
      expect(document.querySelector('a[download]')).toBeNull();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('closes on a click on the backdrop but not on its content', async () => {
    const { el, opener } = await modal(images(2));
    await el.show(0);
    caption(el).click();
    expect(dialog(el).open).toBe(true);
    dialog(el).click();
    expect(dialog(el).open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('shows a video with controls, named by its caption', async () => {
    const { el } = await modal([{ name: 'v.mp4', alt: 'Tour', caption: 'Site tour', previewUrl: pixel, originalUrl: '/v.mp4', type: 'video/mp4' }]);
    await el.show(0);
    const video = el.shadowRoot!.querySelector('video')!;
    expect(video.controls).toBe(true);
    expect(video.autoplay).toBe(false);
    expect(video.getAttribute('aria-label')).toBe('Site tour');
    expect(el.shadowRoot!.querySelector('img')).toBeNull();
  });

  it('passes axe while open', async () => {
    const { el } = await modal(images(3));
    await el.show(0);
    await expectNoAxeViolations(el);
  });
});
