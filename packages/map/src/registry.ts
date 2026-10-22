import { brand } from '@starches/contracts/runtime';
import type { CoreApi } from '@starches/contracts/runtime';
import type { BasemapDefinition, OverlayDefinition } from '@starches/contracts';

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

export interface Registry {
  extend<K extends keyof ExtensionPoints>(point: K, value: ExtensionPoints[K]): void;
  extensions<K extends keyof ExtensionPoints>(point: K): ExtensionPoints[K][];
}

export function createRegistry(): Registry {
  const lists = new Map<string, unknown[]>();
  return {
    extend(point, value) {
      const list = lists.get(point) ?? [];
      list.push(value);
      lists.set(point, list);
    },
    extensions<K extends keyof ExtensionPoints>(point: K) {
      return [...(lists.get(point) ?? [])] as ExtensionPoints[K][];
    },
  };
}

const registryKey = Symbol.for(`${brand.slug}:mapRegistry`);

/** The registry shared through the site instance, created by whoever asks first; kept on the instance so every bundle copy sees one. */
export function mapRegistry(instance: CoreApi): Registry {
  const holder = instance as unknown as Record<symbol, Registry | undefined>;
  if (!holder[registryKey]) {
    holder[registryKey] = createRegistry();
    instance.provide('mapRegistry', holder[registryKey]);
  }
  return holder[registryKey];
}
