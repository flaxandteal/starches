import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import type { ImageInput } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

async function downloadImage(e: Event, url: string): Promise<void> {
  e.preventDefault();

  if (!url) return;

  try {
    const response = await fetch(url);
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = url.split('/').pop() ?? '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  } catch (error) {
    console.error('Download failed:', error);
    window.open(url, '_blank');
  }
}

// The focused element, looking inside shadow roots, so focus can go back to a button inside a component.
function focusedElement(): HTMLElement | undefined {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement ? el : undefined;
}

/** A modal dialog showing one of `images` at a time, with its caption, previous and next, and download links; `show(index)` opens it, and closing it returns focus to whatever opened it. */
export class ImageModal extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        display: contents;
      }

      dialog {
        padding: 0;
        border: 0;
        max-width: min(100%, 64rem);
        max-height: 100%;
        color: ${token('media.backdrop.text')};
        background: ${token('media.backdrop.background')};
      }

      figure {
        display: flex;
        flex-direction: column;
        gap: ${token('space.sm')};
        margin: 0;
        padding: ${token('space.md')};
      }

      img,
      video {
        display: block;
        margin: 0 auto;
        max-width: 100%;
        max-height: 75vh;
        object-fit: contain;
      }

      figcaption {
        font-size: ${token('font.size.sm')};
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('space.sm')};
        padding: 0 ${token('space.md')} ${token('space.md')};
      }

      button {
        padding: ${token('button.padding-block')} ${token('button.padding-inline')};
        border: 1px solid ${token('button.secondary.border')};
        border-radius: ${token('button.radius')};
        font: inherit;
        color: ${token('button.secondary.text')};
        background: ${token('button.secondary.background')};
        cursor: pointer;
      }

      .close {
        margin-inline-start: auto;
      }

      dialog::backdrop {
        background: ${token('media.backdrop.background')};
      }
    `,
  ];

  @property({ attribute: false })
  images: ImageInput[] = [];

  @state()
  index = 0;

  private opener?: HTMLElement;

  private get dialog(): HTMLDialogElement {
    return this.renderRoot.querySelector('dialog')!;
  }

  /** Opens the dialog on image `index`. */
  async show(index: number): Promise<void> {
    this.opener = focusedElement();
    this.index = index;
    await this.updateComplete;
    this.dialog.showModal();
  }

  close(): void {
    this.dialog.close();
  }

  private step(by: number): void {
    const count = this.images.length;
    this.index = (this.index + by + count) % count;
  }

  private onKeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowLeft') this.step(-1);
    else if (e.key === 'ArrowRight') this.step(1);
  }

  // A click on the backdrop lands on the dialog itself; the dialog has no padding, so a click inside lands on its content.
  private onClick(e: MouseEvent): void {
    if (e.target === this.dialog) this.close();
  }

  private onClose(): void {
    this.renderRoot.querySelector('video')?.pause();
    this.opener?.focus();
    this.opener = undefined;
  }

  render() {
    const image: ImageInput | undefined = this.images[this.index];
    const caption = image ? image.caption || image.alt : '';
    const isVideo = !!image?.type?.startsWith('video');
    const preview = image?.previewUrl || undefined;
    const original = image?.originalUrl || undefined;
    const many = this.images.length > 1;

    return html`
      <dialog part="dialog" aria-labelledby="caption" @keydown=${this.onKeydown} @click=${this.onClick} @close=${this.onClose}>
        <figure>
          ${!image ? nothing : isVideo
            ? html`<video part="video" controls playsinline src=${ifDefined(original)} poster=${ifDefined(preview)} aria-label=${caption}></video>`
            : html`<img part="image" src=${ifDefined(preview)} alt=${image.alt}>`}
          <figcaption id="caption" part="caption" aria-live="polite">${caption}</figcaption>
        </figure>
        <div class="actions" part="actions">
          ${many ? html`
            <button type="button" part="previous" @click=${() => this.step(-1)}>Previous</button>
            <button type="button" part="next" @click=${() => this.step(1)}>Next</button>
          ` : nothing}
          ${original ? html`<button type="button" part="download" @click=${(e: Event) => downloadImage(e, original)}>Download original</button>` : nothing}
          ${preview && !isVideo ? html`<button type="button" part="download" @click=${(e: Event) => downloadImage(e, preview)}>Download reduced image</button>` : nothing}
          <button type="button" class="close" part="close" @click=${this.close}>Close</button>
        </div>
      </dialog>
    `;
  }
}

define('image-modal', ImageModal);

type ImageModalTag = Record<`${typeof brand.elementPrefix}-image-modal`, ImageModal>;

declare global {
  interface HTMLElementTagNameMap extends ImageModalTag {}
}
