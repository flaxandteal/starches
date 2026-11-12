export { brand } from './brand.js';
import { brand } from './brand.js';

export const CONTRACTS_VERSION = 1;

/** Within-build join key between search results and spatial data. Never persist one. */
export type PagefindHash = string & { readonly __kind?: 'PagefindHash' };
/** The stable `resourceinstanceid`; the only id that may be persisted. */
export type ResourceId = string & { readonly __kind?: 'ResourceId' };

export type Bbox = [number, number, number, number];

/** What search needs from the map's viewport: the hashes in view and the feature records. */
export interface Viewport {
  ids(): Set<string> | null | false;
  records(onHeader?: (header: { featuresCount: number }) => void): Promise<any[] | null>;
}

export type PolygonFilter = <R extends { id: string; data?: () => Promise<any> }>(
  results: R[],
  polygon: any,
  pointOf: (hash: string) => [number, number] | undefined,
) => Promise<R[]>;

export interface AssetRef {
  id: ResourceId | null;
  slug: string;
}

export interface SearchParams {
  searchTerm?: string;
  geoBounds?: Bbox;
  searchFilters?: { [k: string]: string[] };
  selectionPolygon?: GeoJSON.Polygon | null;
}

/** Where a person came from when they opened a record: a tool's ordered refs and the one they opened. */
export interface NavigationContext {
  source: string;
  buildId: string;
  refs: string[];
  position: number;
  slug: string;
  backUrl: string;
}

export interface NavigationEntry {
  slug: string;
  title: string;
}

/** Provided by a tool as `navigation:<source>`; turns one of its refs into a record's slug and title. */
export type NavigationResolver = (ref: string) => Promise<NavigationEntry>;

export interface TextSearch {
  search(q: string, filters?: { [k: string]: string[] }): Promise<PagefindHash[]>;
  getById(id: ResourceId): Promise<unknown>;
}

export interface SpatialIndex {
  idsInBounds(bbox: Bbox): Promise<PagefindHash[]>;
  nearest(pt: [number, number]): Promise<PagefindHash | undefined>;
  pointOf(hash: PagefindHash): [number, number] | undefined;
}

export interface Features {
  inBounds(bbox: Bbox): Promise<GeoJSON.Feature[]>;
  forIds(ids: PagefindHash[]): Promise<GeoJSON.Feature[]>;
}

export interface Records {
  load(slugOrId: string): Promise<unknown>;
}

export interface Relations {
  related(id: ResourceId): Promise<ResourceId[]>;
  query(ir: unknown): Promise<ResourceId[]>;
}

export interface Sync {
  pull(): Promise<void>;
  push(ops: unknown[]): Promise<void>;
  observations(id: ResourceId): Promise<unknown[]>;
}

export const EVENT_NAMES = ['results', 'select', 'bounds', 'context', 'error'] as const;
export type CoreEventName = (typeof EVENT_NAMES)[number];

export interface CoreEventDetail {
  results: AssetRef[];
  select: ResourceId | null;
  bounds: Bbox;
  context: NavigationContext;
  error: Error;
}

/** The DOM event name for a core event, prefixed from the brand. */
export function eventName(name: CoreEventName): string {
  return `${brand.eventPrefix}${name}`;
}

/** The custom property a design token is emitted as, e.g. `map.draw.color` to `<cssPrefix>-map-draw-color`. */
export function tokenProperty(path: string): string {
  return `${brand.cssPrefix}-${path.replaceAll('.', '-')}`;
}

export interface CoreApi {
  provide(name: string, value: unknown): void;
  has(name: string): boolean;
  get<T = unknown>(name: string): Promise<T>;
  on<N extends CoreEventName>(name: N, fn: (detail: CoreEventDetail[N]) => void): () => void;
  emit<N extends CoreEventName>(name: N, detail: CoreEventDetail[N]): void;
}
