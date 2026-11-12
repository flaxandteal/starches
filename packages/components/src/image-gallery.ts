import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { recordContext, type ImageInput } from './context.js';
import { define } from './define.js';
import type { ImageModal } from './image-modal.js';
import './image-modal.js';
import { reducedMotion } from './reduced-motion.js';
import { SwiperController, autoplays, swiperConfigs, type SwiperConfigName } from './swiper-controller.js';

const modalTag = unsafeStatic(`${brand.elementPrefix}-image-modal`);

/** The record's images in a Swiper carousel, with its own image modal when `show-modal` is set; hides itself with no images. Renders in the light DOM so the page's Swiper styles apply. */
export class ImageGallery extends LitElement {
  @property() accessor config: string = 'hero';
  @property({ attribute: 'show-modal', converter: (value: string | null) => value !== null && value !== 'false' }) accessor showModal: boolean = false;
  @property({ type: Number }) accessor count: number | undefined;
  @property({ type: Array }) accessor images: ImageInput[] = [];
  /** Whether autoplay is stopped; it starts stopped for a visitor who asks for reduced motion. */
  @state() accessor paused = reducedMotion();
  shown: ImageInput[] = [];
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });
  private swiper = new SwiperController(this);
  private shownFrom?: ImageInput[];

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
    const pausable = autoplays(this.config);

    return staticHtml`
      <div class="swiper-wrapper">
        ${this.shown.map((image, index) => html`
          <div class="swiper-slide ${this.config}">
            ${altText ? html`<div class="slide-text">${image.alt}</div>` : nothing}
            ${this.showModal
              ? html`<button type="button" class="slide-open" aria-haspopup="dialog" @click=${() => this.querySelector<ImageModal>('.image-modal')!.show(index)}>${this.slideContent(image, index)}</button>`
              : this.slideContent(image, index)}
          </div>
        `)}
      </div>
      <div class="swiper-pagination"></div>
      ${navigation ? html`<div class="swiper-button-prev"></div><div class="swiper-button-next"></div>` : nothing}
      ${pausable ? html`<button type="button" class="autoplay-toggle" @click=${() => { this.paused = !this.paused; }}>${this.paused ? 'Play slideshow' : 'Pause slideshow'}</button>` : nothing}
      ${this.showModal ? staticHtml`<${modalTag} class="image-modal" .images=${this.shown}></${modalTag}>` : nothing}
    `;
  }

  private slideContent(image: ImageInput, index: number) {
    return image.type?.startsWith('video')
      ? html`<div class="swiper-video">${this.slideImage(image, index)}<div>&#9658;</div></div>`
      : this.slideImage(image, index);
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
