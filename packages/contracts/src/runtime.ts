import type { BasemapDefinition, OverlayDefinition } from './generated/types.js';

export { brand } from './brand.js';
import { brand } from './brand.js';

export const CONTRACTS_VERSION = 1;

/** Within-build join key between search results and spatial data. Never persist one. */
export type PagefindHash = string & { readonly __kind?: 'PagefindHash' };
/** The stable `resourceinstanceid`; the only id that may be persisted. */
export type ResourceId = string & { readonly __kind?: 'ResourceId' };

export type Bbox = [number, number, number, number];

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

export interface SearchContext {
  resultIds: AssetRef[];
  searchParams: SearchParams;
  timestamp: number;
}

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
  context: SearchContext;
  error: Error;
}

/** The DOM event name for a core event, prefixed from the brand. */
export function eventName(name: CoreEventName): string {
  return `${brand.eventPrefix}${name}`;
}

export interface CoreApi {
  provide(name: string, value: unknown): void;
  get<T = unknown>(name: string): Promise<T>;
  on<N extends CoreEventName>(name: N, fn: (detail: CoreEventDetail[N]) => void): () => void;
  emit<N extends CoreEventName>(name: N, detail: CoreEventDetail[N]): void;
}

export interface SiteInstance extends CoreApi {
  use(plugin: SitePlugin): void;
  extend<K extends keyof ExtensionPoints>(point: K, value: ExtensionPoints[K]): void;
  extensions<K extends keyof ExtensionPoints>(point: K): ExtensionPoints[K][];
}

export interface SitePlugin {
  name: string;
  version: string;
  requires: { [k: string]: string };
  configSchema: object;
  setup(core: SiteInstance): void | Promise<void>;
}

export interface ExtensionPoints {
  'basemap-loader': {
    canLoad(config: BasemapDefinition): boolean;
    load(
      map: unknown,
      basemapId: string,
      config: BasemapDefinition,
      insertBefore?: string,
    ): Promise<{ basemapId: string; layerIds: string[]; sourceIds: string[] }>;
  };
  'overlay-type': {
    type: string;
    load(map: unknown, overlay: OverlayDefinition): Promise<{ layerId: string; sourceId: string }>;
  };
  'map-options': (options: Record<string, unknown>) => Record<string, unknown>;
  'detail-action': { id: string; run(ctx: unknown): void | Promise<void> };
  'map-control': {
    id: string;
    buttons(container: unknown): void;
    attach(map: unknown, hooks: unknown): void;
    clear(skipCallback?: boolean): void;
  };
  'image-gallery': { show(container: unknown, images: unknown[]): void };
  'page-type': { model: string; element: string };
}
