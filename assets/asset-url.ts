/** Sets `full` on the URL's query, keeping the search params that asset navigation reads. */
export function withFullParam(href: string, full: boolean): string {
  const url = new URL(href);
  url.searchParams.set('full', String(full));
  return url.pathname + url.search;
}
