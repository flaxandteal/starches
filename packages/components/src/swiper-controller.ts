import Swiper from 'swiper/bundle';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { ImageInput } from './context.js';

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

/** What the controller needs from the gallery element. */
export interface GalleryHost extends ReactiveControllerHost, HTMLElement {
  config: string;
  showModal: boolean;
  allImages: ImageInput[];
  shown: ImageInput[];
}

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

// The listeners end with the signal, so the page-wide keydown one goes when the gallery does.
function setupModal(host: HTMLElement, imageList: ImageInput[], signal: AbortSignal): void {
  const modal = document.getElementById('image-modal') as HTMLElement;
  const modalImg = document.getElementById('modal-img') as HTMLImageElement;
  const modalVideo = document.getElementById('modal-video') as HTMLVideoElement;
  const modalCaption = document.getElementById('modal-caption') as HTMLElement;
  const closeModal = document.getElementById('close-modal') as HTMLElement;
  const prevBtn = document.getElementById('modal-prev') as HTMLButtonElement;
  const nextBtn = document.getElementById('modal-next') as HTMLButtonElement;
  const downloadOriginalLink = modal?.querySelector('#download-original-image') as HTMLAnchorElement;
  const downloadReducedLink = modal?.querySelector('#download-reduced-image') as HTMLAnchorElement;

  if (!modal || !modalImg || !closeModal) {
    console.error('Modal elements not found');
    return;
  }

  let currentIndex = 0;

  function showImage(index: number): void {
    if (index < 0) index = imageList.length - 1;
    if (index >= imageList.length) index = 0;
    currentIndex = index;

    const image = imageList[currentIndex];
    const isVideo = image.type && image.type.startsWith('video');
    if (isVideo) {
      modalVideo.style.display = 'inline-block';
      modalImg.style.display = 'none';
      modalVideo.src = image.originalUrl ?? '';
      modalVideo.poster = image.previewUrl || '';
      modalVideo.setAttribute('aria-label', image.caption || image.alt || '');
      modalImg.alt = image.caption || image.alt || '';
    } else {
      modalVideo.style.display = 'none';
      modalImg.style.display = 'inline-block';
      modalImg.src = image.previewUrl || '';
      modalImg.alt = image.caption || image.alt || '';
    }
    modalCaption.textContent = modalImg.alt;
  }

  downloadOriginalLink?.addEventListener('click', (e) => {
    const originalImageURL = imageList.find((img) => img.previewUrl === modalImg.src || img.originalUrl === modalImg.src)?.originalUrl || '';
    downloadImage(e, originalImageURL);
  }, { signal });

  downloadReducedLink?.addEventListener('click', (e) => downloadImage(e, modalImg.src), { signal });

  host.querySelectorAll('.swiper-slide img, .swiper-slide .swiper-video').forEach((img, index) => {
    img.addEventListener('click', () => {
      currentIndex = index;
      showImage(currentIndex);
      modal.style.display = 'flex';
    }, { signal });
  });

  prevBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    showImage(currentIndex - 1);
  }, { signal });

  nextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    showImage(currentIndex + 1);
  }, { signal });

  document.addEventListener('keydown', (e) => {
    if (modal.style.display !== 'flex') return;

    if (e.key === 'ArrowLeft') {
      showImage(currentIndex - 1);
    } else if (e.key === 'ArrowRight') {
      showImage(currentIndex + 1);
    } else if (e.key === 'Escape') {
      modal.style.display = 'none';
    }
  }, { signal });

  closeModal.addEventListener('click', () => {
    modal.style.display = 'none';
  }, { signal });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.style.display = 'none';
    }
  }, { signal });
}

/** Creates the Swiper once the gallery has rendered slides and its first image has loaded; destroys it, and the modal listeners, on reset or disconnect. */
export class SwiperController implements ReactiveController {
  private swiper?: Swiper;
  private modal?: AbortController;
  private pending = false;

  constructor(private host: GalleryHost) {
    host.addController(this);
  }

  hostUpdated(): void {
    if (this.swiper || this.pending || this.host.shown.length === 0) return;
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
    this.modal?.abort();
    this.modal = undefined;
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
    if (host.showModal) {
      this.modal = new AbortController();
      setupModal(host, host.allImages, this.modal.signal);
    }
    host.classList.add('loaded');
  }
}
