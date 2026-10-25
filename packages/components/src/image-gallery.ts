import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, html, nothing, type PropertyValues } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { recordContext, type ImageInput } from './context.js';
import { define } from './define.js';
import { SwiperController, swiperConfigs, type SwiperConfigName } from './swiper-controller.js';

/** The record's images in a Swiper carousel with the page's image modal; hides itself with no images. Renders in the light DOM so the page's Swiper styles apply. */
export class ImageGallery extends LitElement {
  static properties = {
    config: {},
    showModal: { attribute: 'show-modal', converter: (value: string | null) => value !== null && value !== 'false' },
    count: { type: Number },
    images: { attribute: false },
  };

  declare config: string;
  declare showModal: boolean;
  declare count?: number;
  declare images: ImageInput[];
  shown: ImageInput[] = [];
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });
  private swiper = new SwiperController(this);
  private shownFrom?: ImageInput[];

  constructor() {
    super();
    this.config = 'hero';
    this.showModal = false;
    this.images = [];
  }

  // Inside an asset page the record's images win over the `images` property.
  get allImages(): ImageInput[] {
    return this.record.value?.images ?? this.images;
  }

  createRenderRoot(): HTMLElement {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.classList.add('swiper');
  }

  willUpdate(changed: PropertyValues): void {
    const images = this.allImages;
    if (images === this.shownFrom && !changed.has('count') && !changed.has('config')) return;
    this.shownFrom = images;
    this.shown = this.count ? [...images].sort(() => Math.random() - 0.5).slice(0, this.count) : images;
    this.hidden = images.length === 0;
    this.swiper.reset();
  }

  render() {
    const config = swiperConfigs[this.config as SwiperConfigName];
    const altText = 'includeAltText' in config;
    const navigation = 'navigation' in config;

    return html`
      <div class="swiper-wrapper">
        ${this.shown.map((image, index) => html`
          <div class="swiper-slide ${this.config}">
            ${altText ? html`<div class="slide-text">${image.alt}</div>` : nothing}
            ${image.type?.startsWith('video')
              ? html`<div class="swiper-video">${this.slideImage(image, index)}<div>&#9658;</div></div>`
              : this.slideImage(image, index)}
          </div>
        `)}
      </div>
      <div class="swiper-pagination"></div>
      ${navigation ? html`<div class="swiper-button-prev"></div><div class="swiper-button-next"></div>` : nothing}
    `;
  }

  // Every image but the first loads lazily.
  private slideImage(image: ImageInput, index: number) {
    return html`<img src=${image.previewUrl ?? ''} alt=${image.alt} loading=${index > 0 ? 'lazy' : 'eager'} style=${styleMap({ cursor: 'pointer' })}>`;
  }
}

define('image-gallery', ImageGallery);

type ImageGalleryTag = Record<`${typeof brand.elementPrefix}-image-gallery`, ImageGallery>;

declare global {
  interface HTMLElementTagNameMap extends ImageGalleryTag {}
}
