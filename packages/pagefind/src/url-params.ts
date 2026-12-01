import type { SearchParams } from '@starches/contracts/runtime';
import type { SearchFilters } from './search.js';

export const SEARCH_URL_PARAMS = ['searchTerm', 'geoBounds', 'searchFilters', 'selectionPolygon'] as const;
const MAX_TERM_LENGTH = 256;

function parseJson(name: string, text: string, warn?: (message: string) => void): any {
  try {
    return JSON.parse(text);
  } catch {
    warn?.(`Ignoring malformed JSON in URL parameter ${name}`);
    return undefined;
  }
}

function isBbox(value: unknown): value is [number, number, number, number] {
  return Array.isArray(value) && value.length === 4 && value.every((n) => Number.isFinite(n));
}

function stringArraysOnly(filters: Record<string, unknown>, warn?: (message: string) => void): SearchFilters | undefined {
  const kept: SearchFilters = {};
  for (const [name, values] of Object.entries(filters)) {
    if (Array.isArray(values) && values.every((value) => typeof value === 'string')) kept[name] = values;
    else warn?.(`Ignoring searchFilters.${name}: not a list of strings`);
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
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

  if (urlTerm && urlTerm != 'null' && urlTerm.length <= MAX_TERM_LENGTH) {
    changed ||= (params.searchTerm !== urlTerm);
    params.searchTerm = urlTerm;
  } else {
    changed ||= !!params.searchTerm;
    params.searchTerm = undefined;
  }

  const candidateFilters = urlFilters && urlFilters !== '{}' ? parseJson('searchFilters', urlFilters, warn) : undefined;
  const parsedFilters = candidateFilters && typeof candidateFilters === 'object' && !Array.isArray(candidateFilters)
    ? stringArraysOnly(candidateFilters, warn) : undefined;
  if (parsedFilters !== undefined) {
    changed ||= (JSON.stringify(params.searchFilters) !== JSON.stringify(parsedFilters));
    params.searchFilters = parsedFilters;
  } else {
    changed ||= !!params.searchFilters && Object.keys(params.searchFilters).length > 0;
    params.searchFilters = undefined;
  }

  const candidateBounds = urlBounds ? parseJson('geoBounds', urlBounds, warn) : undefined;
  const parsedBounds = isBbox(candidateBounds) ? candidateBounds : undefined;
  if (candidateBounds !== undefined && parsedBounds === undefined) warn?.('Ignoring geoBounds that are not four numbers');
  if (parsedBounds !== undefined) {
    changed ||= (JSON.stringify(params.geoBounds) !== JSON.stringify(parsedBounds));
    params.geoBounds = parsedBounds;
  } else {
    changed ||= !!params.geoBounds;
    params.geoBounds = undefined;
  }

  const candidatePolygon = urlPolygon ? parseJson('selectionPolygon', urlPolygon, warn) : undefined;
  const parsedPolygon = candidatePolygon?.type === 'Polygon' && Array.isArray(candidatePolygon.coordinates)
    ? candidatePolygon : undefined;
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
