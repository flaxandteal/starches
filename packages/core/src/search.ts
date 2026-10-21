import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { AssetRef } from '@starches/contracts/runtime';
import type { Viewport } from './viewport.js';

export interface SearchResult {
  id: string;
  filters?: Record<string, string[]>;
  data?: () => Promise<any>;
}

export type SearchFilters = Record<string, string[]>;
export interface SearchSettings {
  filters?: SearchFilters;
}

/** What comes back from a text search; other fields (filter counts and so on) pass through to the caller. */
export interface SearchOutcome {
  results: SearchResult[];
  covered: boolean;
  context?: { term: string; settings?: SearchSettings };
  geofilteredResultCount?: number;
  unfilteredResultCount?: number;
  [extra: string]: any;
}

export interface SearchDeps {
  text: { search(term: string, settings?: SearchSettings): Promise<{ results: SearchResult[] }> };
  viewport: Pick<Viewport, 'ids' | 'records'>;
  toResult(record: any): SearchResult;
  pointOf(hash: string): [number, number] | undefined;
  config: { minSearchLength: number; minSearchZoom: number; maxMapPoints: number };
  emit(name: 'results', detail: AssetRef[]): void;
}

export interface Search {
  run(term: string, settings: SearchSettings | undefined, options: { zoom?: number; polygon?: any }): Promise<SearchOutcome>;
}

/** Keeps the results whose point is inside the polygon; points come from the index, and only a result it cannot place calls data(). */
export async function filterByPolygon(
  results: SearchResult[],
  polygon: any,
  pointOf: (hash: string) => [number, number] | undefined,
): Promise<SearchResult[]> {
  const inside = await Promise.all(results.map(async (r) => {
    try {
      let coordinates = pointOf(r.id);
      if (!coordinates) {
        const data = await r.data!();
        if (!data.meta?.location) return false;
        const loc = JSON.parse(data.meta.location);
        coordinates = [loc[0], loc[1]];
      }
      return booleanPointInPolygon({ type: 'Point', coordinates }, polygon);
    } catch {
      return false;
    }
  }));
  return results.filter((_, i) => inside[i]);
}

function hasAny(filters: SearchFilters | undefined): boolean {
  return !!filters && Object.values(filters).some((values) => values.length > 0);
}

// A filter present on only one side is not counted as a change.
function filtersChanged(last: SearchFilters | undefined, next: SearchFilters | undefined): boolean {
  if (!hasAny(last) || !hasAny(next)) return hasAny(last) !== hasAny(next);
  for (const key of Object.keys(next!)) {
    if (last![key] && JSON.stringify(next![key]) !== JSON.stringify(last![key])) return true;
  }
  return false;
}

/** Runs one search at a time: text or map-only, limited to the viewport and polygon, capped, then emits `results`. */
export function createSearch(deps: SearchDeps): Search {
  const { text, viewport, toResult, pointOf, config, emit } = deps;
  let lastTerm: string | undefined;
  let lastFilters: SearchFilters | undefined;
  let cached: any;
  let totalFeatures: number | undefined;
  let mapped: { source: unknown; results: SearchResult[] } | null = null;

  async function mapOnly(filters: SearchFilters | undefined): Promise<any> {
    const records = await viewport.records((header) => { totalFeatures = header.featuresCount; });
    if (mapped?.source !== records && records) mapped = { source: records, results: records.map(toResult) };
    const results: any = { results: records ? mapped!.results : records, unfilteredResultCount: totalFeatures };
    if (hasAny(filters)) {
      results.results = results.results?.filter((result: SearchResult) =>
        Object.entries(filters!).every(([name, values]) => {
          const have = result.filters?.[name];
          return have && values.some((value) => have.includes(value));
        }));
    }
    return results;
  }

  async function textSearch(term: string, settings: SearchSettings | undefined, changed: boolean): Promise<any> {
    let results: any;
    if (!cached || lastTerm !== term || changed) {
      const trimmed = term.trim().replace(/^"+|"+$/g, '');
      const searchTerm = trimmed.length <= 2 ? `"${trimmed}"` : term;
      results = await text.search(searchTerm, settings);
      cached = results;
      results.unfilteredResults = results.results;
    } else {
      results = cached;
      results.results = results.unfilteredResults;
    }
    const inView = viewport.ids();
    if (inView) results.results = results.results.filter((r: SearchResult) => inView.has(r.id));
    return results;
  }

  return {
    async run(term, settings, { zoom, polygon }) {
      const shortTerm = !term || term.trim().length < config.minSearchLength;
      if ((!zoom || zoom < config.minSearchZoom) && shortTerm) return { results: [], covered: true };

      const changed = filtersChanged(lastFilters, settings?.filters);
      const results = shortTerm ? await mapOnly(settings?.filters) : await textSearch(term, settings, changed);

      if (polygon && results.results) results.results = await filterByPolygon(results.results, polygon, pointOf);

      lastTerm = term;
      lastFilters = settings?.filters && JSON.parse(JSON.stringify(settings.filters));
      results.context = { term, settings };
      results.results = (results.results || []).slice(0, config.maxMapPoints);
      results.geofilteredResultCount = results.results.length;
      results.covered = false;
      emit('results', results.results.map((r: SearchResult) => ({ id: null, slug: r.id })));
      return results;
    },
  };
}
