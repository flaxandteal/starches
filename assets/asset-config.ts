import { slugify } from './alizarin-loader';
import type { getConfig } from '@starches/core/page';

export interface AssetUrlParams {
  slug: string;
  publicView: boolean;
}

export type Config = Awaited<ReturnType<typeof getConfig>>;

// URL parameter parsing (distinct from search context params)
export function parseAssetUrlParams(config: Config): AssetUrlParams {
  const urlParams = new URLSearchParams(window.location.search);
  const slug = urlParams.get("slug");
  const fullParam = urlParams.get("full");

  if (!slug || slug !== slugify(slug)) {
    console.error("Bad slug");
  }

  return {
    slug: slug || '',
    publicView: fullParam ? fullParam === "false" : !config.asset?.defaultShowFull
  };
}

export function setupSwapLink(slug: string, publicView: boolean, config: Config): void {
  const swapLink = document.querySelector<HTMLAnchorElement>("a#swap-link");
  if (swapLink) {
    swapLink.href = `?slug=${slug}&full=${publicView}`;
    swapLink.innerHTML = publicView ? "visit full view" : "visit public view";
  }

  const swapLinkPublic = document.querySelector<HTMLAnchorElement>("a#swap-link-public");
  if (swapLinkPublic) {
    if (publicView && config.asset?.defaultShowFull) {
      swapLinkPublic.href = `?slug=${slug}&full=true`;
      swapLinkPublic.removeAttribute('hidden');
    } else {
      swapLinkPublic.setAttribute('hidden', '');
    }
  }
}

export function relationsOptions(config: Config) {
  if (!config.relations) return undefined;
  const { wasmModule, indexBaseUrl, rdfBaseUri } = config.relations;
  return { wasmModule, indexBaseUrl, rdfBaseUri };
}
