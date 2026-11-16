import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import './figure.js';
import type { ImageFigure } from './figure.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-figure`;
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

async function figure(attributes: string): Promise<ImageFigure> {
  document.body.insertAdjacentHTML('beforeend', `<${tag} ${attributes}></${tag}>`);
  const el = document.querySelector<ImageFigure>(tag)!;
  await el.updateComplete;
  return el;
}

const dialog = (el: ImageFigure) => el.shadowRoot!.querySelector(`${brand.elementPrefix}-image-modal`)!.shadowRoot!.querySelector('dialog')!;

afterEach(() => {
  document.body.replaceChildren();
});

describe('figure', () => {
  it('shows the image with its caption and credit', async () => {
    const el = await figure(`src="${pixel}" alt="The mill from the river" caption="The mill in 1910." credit="Photo: County archive"`);
    expect(el.shadowRoot!.querySelector('img')!.alt).toBe('The mill from the river');
    expect(el.shadowRoot!.querySelector('figcaption')!.textContent).toBe('The mill in 1910. Photo: County archive');
    expect(el.shadowRoot!.querySelector('.credit')!.textContent).toBe('Photo: County archive');
  });

  it('has no caption when given neither caption nor credit', async () => {
    const el = await figure(`src="${pixel}" alt="A mill"`);
    expect(el.shadowRoot!.querySelector('img')!.alt).toBe('A mill');
    expect(el.shadowRoot!.querySelector('figcaption')).toBeNull();
  });

  it('opens the modal with caption and credit, and closing it returns focus to the image', async () => {
    const el = await figure(`src="${pixel}" alt="A mill" caption="The mill." credit="Photo: archive" original="/full/mill.jpg"`);
    const open = el.shadowRoot!.querySelector('button')!;
    open.focus();
    open.click();
    await vi.waitFor(() => expect(dialog(el).open).toBe(true));
    expect(dialog(el).querySelector('figcaption')!.textContent).toBe('The mill. Photo: archive');
    const fetched = vi.spyOn(window, 'fetch').mockRejectedValue(new Error('offline'));
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    vi.spyOn(console, 'error').mockReturnValue();
    try {
      dialog(el).querySelector<HTMLButtonElement>('[part="download"]')!.click();
      expect(fetched).toHaveBeenCalledWith('/full/mill.jpg');
      await vi.waitFor(() => expect(opened).toHaveBeenCalled());
    } finally {
      vi.restoreAllMocks();
    }
    // Escape itself is covered in the image modal's tests; a keyboard command here hit "Frame was detached" when the full suite ran on a fresh install.
    dialog(el).close();
    expect(dialog(el).open).toBe(false);
    expect(el.shadowRoot!.activeElement).toBe(open);
  });

  it('passes axe', async () => {
    const el = await figure(`src="${pixel}" alt="A mill" caption="The mill." credit="Photo: archive"`);
    el.shadowRoot!.querySelector('img')!.style.width = '12rem';
    await expectNoAxeViolations(el);
  });
});
