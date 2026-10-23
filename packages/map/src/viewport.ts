import type { Viewport as SearchViewport } from '@starches/contracts/runtime';
import type { Bbox, FeatureRecord, Spatial } from './spatial.js';

export interface Viewport extends SearchViewport {
  readonly bounds: Bbox | null;
  /** The hashes in view: null for no limit, false for "off" until the next change, an empty set for nothing. */
  ids(): Set<string> | null | false;
  /** The feature records in view, read once per change; null when there are no bounds. */
  records(onHeader?: (header: { featuresCount: number }) => void): Promise<FeatureRecord[] | null>;
  setBounds(bbox: Bbox): void;
  clear(): void;
  disable(): void;
  /** Nothing is in view (the selection polygon is off screen); keeps the last bounds. */
  setEmpty(): void;
}

/** Holds the area the search is limited to and emits `bounds` whenever it changes. */
export function createViewport(spatial: Spatial, emit: (name: 'bounds', bbox: Bbox) => void): Viewport {
  let bounds: Bbox | null = null;
  let ids: Set<string> | null | false = null;
  let cache: Promise<FeatureRecord[]> | null = null;

  function change(nextIds: Set<string> | null | false, nextBounds: Bbox | null) {
    ids = nextIds;
    bounds = nextBounds;
    cache = null;
    if (nextBounds) emit('bounds', nextBounds);
  }

  return {
    get bounds() {
      return bounds;
    },
    ids: () => ids,
    async records(onHeader) {
      if (!bounds) return null;
      if (ids && ids.size === 0) return [];
      cache ??= spatial.inBounds(bounds, onHeader);
      return cache;
    },
    setBounds(bbox) {
      change(spatial.idsInBounds(bbox), bbox);
    },
    clear() {
      change(null, null);
    },
    disable() {
      change(false, null);
    },
    setEmpty() {
      change(new Set(), bounds);
    },
  };
}

/** The map bbox cut down to the selection polygon's bbox, or 'empty' when they do not overlap. */
export function clipToPolygon(mapBbox: Bbox, polygon: { coordinates: number[][][] } | null | undefined): Bbox | 'empty' {
  const ring = polygon?.coordinates?.[0];
  if (!ring) return mapBbox;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const clipped: Bbox = [
    Math.max(mapBbox[0], minX),
    Math.max(mapBbox[1], minY),
    Math.min(mapBbox[2], maxX),
    Math.min(mapBbox[3], maxY),
  ];
  return clipped[0] < clipped[2] && clipped[1] < clipped[3] ? clipped : 'empty';
}
