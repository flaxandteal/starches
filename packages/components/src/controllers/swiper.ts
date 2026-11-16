import Swiper from 'swiper/bundle';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { ImageInput } from '../context/record.js';

export const swiperConfigs = {
  coverflow: {
    effect: 'coverflow',
    grabCursor: true,
    direction: 'horizontal',
    coverflowEffect: {
      rotate: 50,
      stretch: 0,
      depth: 100,
      modifier: 1,
      slideShadows: true,
    },
    slidesPerView: 'auto',
    centeredSlides: true,
    pagination: {
      clickable: true,
      el: '.swiper-pagination',
    },
    navigation: {
      nextEl: '.swiper-button-next',
      prevEl: '.swiper-button-prev',
    },
    watchSlidesProgress: true,
    slideToClickedSlide: true,
  },
  hero: {
    loop: true,
    autoplay: {
      delay: 6000,
      disableOnInteraction: false,
    },
    pagination: {
      clickable: true,
      el: '.swiper-pagination',
    },
    includeAltText: true,
  },
} as const;

export type SwiperConfigName = keyof typeof swiperConfigs;

/** True when the named config advances the slides by itself. */
export function autoplays(config: string): boolean {
  return 'autoplay' in (swiperConfigs[config as SwiperConfigName] ?? {});
}

/** What the controller needs from the gallery element. */
export interface GalleryHost extends ReactiveControllerHost, HTMLElement {
  config: string;
  shown: ImageInput[];
  paused: boolean;
}

/** Creates the Swiper once the gallery has rendered slides and its first image has loaded, starts or stops its autoplay as the gallery's `paused` says, and destroys it on reset or disconnect. */
export class SwiperController implements ReactiveController {
  private swiper?: Swiper;
  private pending = false;

  constructor(private host: GalleryHost) {
    host.addController(this);
  }

  hostUpdated(): void {
    if (this.swiper) {
      this.syncAutoplay();
      return;
    }
    if (this.pending || this.host.shown.length === 0) return;
    this.pending = true;
    const first = this.host.querySelector('.swiper-slide img') as HTMLImageElement | null;
    if (!first || first.complete) {
      this.create();
      return;
    }
    first.addEventListener('load', () => this.create(), { once: true });
    first.addEventListener('error', () => this.create(), { once: true });
  }

  hostDisconnected(): void {
    this.reset();
  }

  /** Tears the Swiper down, so the next update builds a new one for the new slides. */
  reset(): void {
    this.swiper?.destroy(true, true);
    this.swiper = undefined;
    this.pending = false;
    this.host.classList.remove('loaded');
  }

  private create(): void {
    const { host } = this;
    if (!this.pending || !host.isConnected) return;
    this.pending = false;
    const config = host.config;
    if (!config) console.error('No config has been set for Swiper');
    this.swiper = new Swiper(host, swiperConfigs[config as SwiperConfigName]);
    this.syncAutoplay();
    host.classList.add('loaded');
  }

  private syncAutoplay(): void {
    const autoplay = this.swiper?.autoplay;
    if (!autoplay || !autoplays(this.host.config)) return;
    if (this.host.paused && autoplay.running) autoplay.stop();
    else if (!this.host.paused && !autoplay.running) autoplay.start();
  }
}
