import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { AssetRef, NavigationContext, NavigationResolver } from '@starches/contracts/runtime';
import { resolveNeighbours, type ResolvedNeighbours } from '@starches/core';
import { debug, debugError, getNavigationContext, getSiteInstance, loadManifest, type INavigationContext, type SearchParams } from '@starches/core/page';
import type { AssetNavigation } from '@starches/components';

/** What a site with search provides as `searchContext`: the search URL state a record links back to. */
export interface SearchContext {
  getSearchParams(): Promise<SearchParams>;
  makeSearchQuery(path: string | null, searchParams?: SearchParams): Promise<string>;
  getAssetUrlWithContext(ref: Pick<AssetRef, 'slug'>): Promise<string>;
  writeLastViewed(ref: AssetRef): void;
}

function resolverFor(source: string): Promise<NavigationResolver | undefined> {
  const name = `navigation:${source}`;
  const instance = getSiteInstance();
  return Promise.resolve(instance.has(name) ? instance.get<NavigationResolver>(name) : undefined);
}

/** Prev/next and the links back to the search results; prev/next needs the asset page as its host, and a theme without one gets the back links only. */
export class NavigationController implements ReactiveController {
  private pager?: { navigation: INavigationContext; context: NavigationContext; neighbours: ResolvedNeighbours };

  constructor(host: ReactiveControllerHost | undefined, private search: SearchContext, private setNavigation: (navigation: AssetNavigation) => void) {
    host?.addController(this);
  }

  hostConnected(): void {
    document.addEventListener('click', this.onClick);
  }

  hostDisconnected(): void {
    document.removeEventListener('click', this.onClick);
  }

  // The pager's links carry the hrefs; saving the new position here keeps the next page's neighbours resolvable.
  private onClick = (event: Event) => {
    if (!this.pager) return;
    const { navigation, context, neighbours: { prev, next } } = this.pager;
    const link = event.composedPath().find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
    if (link?.rel === 'prev' && prev) navigation.save({ ...context, position: context.position - 1, slug: prev.slug });
    if (link?.rel === 'next' && next) navigation.save({ ...context, position: context.position + 1, slug: next.slug });
  };

  async setupAssetNavigation(current: AssetRef): Promise<void> {
    debug("Setting up asset navigation for:", current);

    const searchParams = await this.search.getSearchParams();

    const navigation = await getNavigationContext();
    const context = navigation.load();
    const buildId = (await loadManifest())?.buildId ?? '';
    let neighbours = null;
    try {
      neighbours = await resolveNeighbours(context, { buildId, slug: current.slug }, resolverFor);
    } catch (error) {
      debugError("Could not resolve prev/next:", error);
    }
    const trail = {
      term: searchParams.searchTerm,
      filters: searchParams.searchFilters ?? {},
      area: Boolean(searchParams.geoBounds || searchParams.selectionPolygon),
      backHref: document.querySelector<HTMLAnchorElement>('a.back-link')?.getAttribute('href') ?? '',
    };
    if (!context || !neighbours) {
      debug("No navigation context available");
      this.setNavigation({ trail });
      return;
    }

    const { prev, next, position, total } = neighbours;
    debug("Navigation:", { prev, next, position, total });
    this.setNavigation({
      position,
      total,
      prevHref: prev ? await this.search.getAssetUrlWithContext(prev) : undefined,
      nextHref: next ? await this.search.getAssetUrlWithContext(next) : undefined,
      trail,
    });
    this.pager = { navigation, context, neighbours };
  }

  async setupBackLinks(): Promise<void> {
    // A back link to the page the person came from returns to that exact URL; others carry the URL's search params.
    // The lastViewedAsset in sessionStorage handles the focus/scroll behavior separately
    const searchParams = await this.search.getSearchParams();
    const backUrl = (await getNavigationContext()).load()?.backUrl;
    const backLinks = document.querySelectorAll<HTMLAnchorElement>('a.back-link')
    for (const elt of Array.from(backLinks)) {
      const basePath = new URL(elt.href, window.location.origin).pathname;
      const from = backUrl && new URL(backUrl, window.location.origin);
      elt.href = from && from.pathname === basePath ? from.pathname + from.search : await this.search.makeSearchQuery(basePath, searchParams);
    }
  }
}
