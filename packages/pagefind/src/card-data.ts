import { callSwappable } from '@starches/core';

/** Turns a site path into a link that carries the search context. */
export type SearchQuery = (path: string) => Promise<string>;

/** What a result card binds, from a Pagefind result's data. */
export async function defaultCardData(result: { data: () => Promise<any> }, searchQuery: SearchQuery): Promise<Record<string, unknown>> {
  const data = await result.data();
  const meta = data.meta;
  return {
    ...meta,
    title: meta.title || 'Untitled',
    url: await searchQuery(data.url),
    excerpt: (meta.rawContent ?? '').trim(),
    location: meta.location ? JSON.parse(meta.location) : null,
    slug: meta.slug || '',
  };
}

/** The data for one result's card: the site's `cardData` when it provided one, else the default. */
export function loadCard(result: { data: () => Promise<any> }, searchQuery: SearchQuery): Promise<Record<string, unknown>> {
  return callSwappable('cardData', defaultCardData, result, searchQuery);
}
