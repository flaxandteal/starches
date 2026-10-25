import { brand } from '@starches/contracts';
import type { ImageInput } from '@starches/components/context.js';
import type { ImageGallery } from '@starches/components/image-gallery.js';
import * as params from '@params';

interface BannerImagesConfig {
    path: string;
    images: ImageInput[];
}

const bannerConfig: BannerImagesConfig | undefined = params.carousel;
if (bannerConfig) {
    bannerConfig.path = bannerConfig.path || 'img';
}

const gallery = document.querySelector<ImageGallery>(`${brand.elementPrefix}-image-gallery`);
if (gallery && bannerConfig?.images) {
    gallery.images = bannerConfig.images;
    customElements.whenDefined(gallery.localName)
        .then(() => gallery.updateComplete)
        .then(() => document.querySelector('.hero-banner')?.classList.add('loaded'));
}
