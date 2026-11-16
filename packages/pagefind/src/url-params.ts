import type { SearchParams } from '@starches/contracts/runtime';

export const SEARCH_URL_PARAMS = ['searchTerm', 'geoBounds', 'searchFilters', 'selectionPolygon'] as const;

function parseJson(name: string, text: string, warn?: (message: string) => void): any {
  try {
    return JSON.parse(text);
  } catch {
    warn?.(`Ignoring malformed JSON in URL parameter ${name}`);
    return undefined;
  }
}

/**
 * Reads the four public search params from a query string into `base` (mutated).
 * `changed` compares each param by value against what `base` held.
 */
export function parseSearchParams(
  search: string,
  base?: SearchParams,
  compareEmpty = false,
  warn?: (message: string) => void
): [SearchParams, boolean] {
  let changed = false;

  const urlParams = new URLSearchParams(search);
  const urlFilters = urlParams.get('searchFilters');
  const urlBounds = urlParams.get('geoBounds');
  const urlTerm = urlParams.get('searchTerm');
  const urlPolygon = urlParams.get('selectionPolygon');

  if (!(urlFilters || urlTerm || urlBounds || urlPolygon) && !compareEmpty) {
    return [base || {}, false];
  }

  const params: SearchParams = base || {};

  if (urlTerm && urlTerm != 'null' && /^[_0-9a-z ."'-:{}@]*$/i.exec(urlTerm)) {
    changed ||= (params.searchTerm !== urlTerm);
    params.searchTerm = urlTerm;
  } else {
    changed ||= !!params.searchTerm;
    params.searchTerm = undefined;
  }

  const candidateFilters = urlFilters && urlFilters !== '{}' ? parseJson('searchFilters', urlFilters, warn) : undefined;
  const parsedFilters = candidateFilters && typeof candidateFilters === 'object' && !Array.isArray(candidateFilters)
    ? candidateFilters : undefined;
  if (parsedFilters !== undefined) {
    changed ||= (JSON.stringify(params.searchFilters) !== JSON.stringify(parsedFilters));
    params.searchFilters = parsedFilters;
  } else {
    changed ||= !!params.searchFilters && Object.keys(params.searchFilters).length > 0;
    params.searchFilters = undefined;
  }

  const parsedBounds = urlBounds && /^[-,\[\]_0-9a-f.{}@]*$/i.exec(urlBounds)
    ? parseJson('geoBounds', urlBounds, warn) : undefined;
  if (parsedBounds !== undefined) {
    changed ||= (JSON.stringify(params.geoBounds) !== JSON.stringify(parsedBounds));
    params.geoBounds = parsedBounds;
  } else {
    changed ||= !!params.geoBounds;
    params.geoBounds = undefined;
  }

  const parsedPolygon = urlPolygon && /^[-,\[\]_0-9a-z."':{}@]*$/i.exec(urlPolygon)
    ? parseJson('selectionPolygon', urlPolygon, warn) : undefined;
  if (parsedPolygon !== undefined) {
    changed ||= (JSON.stringify(params.selectionPolygon) !== urlPolygon);
    params.selectionPolygon = parsedPolygon;
  } else {
    changed ||= !!params.selectionPolygon;
    params.selectionPolygon = undefined;
  }

  return [params, changed];
}

/** Builds `pathname + search` for a path and the four public params. */
export function buildSearchUrl(path: string, params: SearchParams): string {
  const url = new URL(path, 'http://localhost');

  if (params.searchTerm) {
    url.searchParams.set('searchTerm', params.searchTerm);
  }
  if (params.geoBounds) {
    url.searchParams.set('geoBounds', JSON.stringify(params.geoBounds));
  }
  if (params.searchFilters) {
    url.searchParams.set('searchFilters', JSON.stringify(params.searchFilters));
  }
  if (params.selectionPolygon) {
    url.searchParams.set('selectionPolygon', JSON.stringify(params.selectionPolygon));
  }

  return url.pathname + url.search;
}
