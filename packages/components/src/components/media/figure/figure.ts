import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import type { ImageInput } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import type { ImageModal } from '../image-modal/image-modal.js';
import '../image-modal/image-modal.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

const modalTag = unsafeStatic(`${brand.elementPrefix}-image-modal`);

/** An image with its caption and credit; activating the image opens it in an image modal, with `original` as the full-size download. */
export class ImageFigure extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      figure {
        display: flex;
        flex-direction: column;
        gap: ${token('space.xs')};
        margin: 0;
      }

      button {
        display: block;
        padding: 0;
        border: 0;
        background: none;
        cursor: zoom-in;
      }

      img {
        display: block;
        width: 100%;
        height: auto;
      }

      figcaption {
        padding: ${token('space.xs')} 0;
        font-size: ${token('font.size.sm')};
        color: ${token('media.caption.text')};
        background: ${token('media.caption.background')};
      }

      .credit {
        display: block;
      }

      @container (min-width: 30rem) {
        .credit {
          display: inline;
        }
      }
    `,
  ];

  @property()
  src: string = '';

  @property()
  alt: string = '';

  @property()
  caption: string = '';

  @property()
  credit: string = '';

  @property()
  original: string = '';

  render() {
    const caption = [this.caption, this.credit].filter(Boolean).join(' ');
    const image: ImageInput = { name: this.src, alt: this.alt, caption, previewUrl: this.src, originalUrl: this.original || this.src };

    return staticHtml`
      <figure part="figure">
        <button type="button" part="open" aria-haspopup="dialog" @click=${() => this.renderRoot.querySelector<ImageModal>('.image-modal')!.show(0)}>
          <img part="image" src=${this.src} alt=${this.alt} loading="lazy">
        </button>
        ${caption ? html`
          <figcaption part="caption">${this.caption}${this.credit ? html` <span class="credit" part="credit">${this.credit}</span>` : nothing}</figcaption>
        ` : nothing}
      </figure>
      <${modalTag} class="image-modal" .images=${[image]}></${modalTag}>
    `;
  }
}

define('figure', ImageFigure);

type ImageFigureTag = Record<`${typeof brand.elementPrefix}-figure`, ImageFigure>;

declare global {
  interface HTMLElementTagNameMap extends ImageFigureTag {}
}
