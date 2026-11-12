import { graphManager, staticStore } from 'alizarin/inline';
import { mapsToObjects } from '../metadata-extractor';
import type { RecordStage } from '../types';

/** Builds `__cache` entries for the resources this record's tiles refer to. */
export const relatedCache: RecordStage = async (state) => {
  const resource = state.resource;
  // Build cache in getValueCache format: {tileId: {nodeId: entry}}
  // Entry formats:
  // - resource-instance: {datatype, id, type, graphId, title, descriptors}
  // - resource-instance-list: {datatype, _: [...entries...], meta}
  type ResourceDescriptors = {name?: string | null, description?: string | null, slug?: string | null, map_popup?: string | null};
  type SingleCacheEntry = {datatype: string, id: string, type: string, graphId: string, title?: string, descriptors?: ResourceDescriptors | null, meta?: any};
  type ListCacheEntry = {datatype: string, _: SingleCacheEntry[], meta?: any};
  type CacheEntry = SingleCacheEntry | ListCacheEntry;

  // First pass: collect all entries per tile/node (since resource-instance-list can have multiple)
  const collectedEntries: Record<string, Record<string, SingleCacheEntry[]>> = {};

  if (resource.tiles) {
    for (const tile of resource.tiles) {
      if (tile.data) {
        // The WASM backend hands tile data over as Maps, which Object.entries sees as empty.
        const data = mapsToObjects(tile.data) as Record<string, unknown>;
        for (const [nodeId, value] of Object.entries(data)) {
          // Handle resource-instance and resource-instance-list data format: [{resourceId: "..."}]
          if (Array.isArray(value)) {
            for (const entry of value) {
              if (entry && typeof entry === 'object' && 'resourceId' in entry) {
                const refId = entry.resourceId;
                // Look up in staticStore registry
                const cached = staticStore.registry.getFull(refId) || staticStore.registry.getSummary(refId);
                if (cached) {
                  const meta = (cached as any).resourceinstance || cached;
                  const graphId = meta.graph_id;
                  // Get model class name from graphManager if available
                  const wkrm = [...graphManager.wkrms.values()].find((w: any) => w.graphId === graphId);
                  const modelClassName = wkrm?.modelClassName || graphId;

                  // Initialize tile/node entry if needed
                  if (!collectedEntries[tile.tileid]) {
                    collectedEntries[tile.tileid] = {};
                  }
                  if (!collectedEntries[tile.tileid][nodeId]) {
                    collectedEntries[tile.tileid][nodeId] = [];
                  }
                  // Collect all entries (don't dedupe - order matters)
                  collectedEntries[tile.tileid][nodeId].push({
                    datatype: 'resource-instance',
                    id: refId,
                    type: modelClassName,
                    graphId: graphId,
                    title: meta.name || meta.descriptors?.name || undefined,
                    // The WASM backend returns descriptors as a wrapped object the record writer cannot serialise.
                    descriptors: meta.descriptors?.toJSON?.() ?? meta.descriptors ?? null,
                  });
                }
              }
            }
          }
        }
      }
    }
  }

  // Second pass: convert to proper cache format based on entry count
  const newCache: Record<string, Record<string, CacheEntry>> = {};
  for (const [tileId, nodeEntries] of Object.entries(collectedEntries)) {
    newCache[tileId] = {};
    for (const [nodeId, entries] of Object.entries(nodeEntries)) {
      if (entries.length === 1) {
        // Single entry - use resource-instance format
        newCache[tileId][nodeId] = entries[0];
      } else if (entries.length > 1) {
        // Multiple entries - use resource-instance-list format
        newCache[tileId][nodeId] = {
          datatype: 'resource-instance-list',
          _: entries,
          meta: {},
        };
      }
    }
  }

  // Set __cache if we found any related resources
  // Merge with existing cache (new entries win for conflicts)
  if (Object.keys(newCache).length > 0) {
    const existingCache = (resource.__cache || {}) as Record<string, Record<string, CacheEntry>>;
    for (const [tileId, nodeEntries] of Object.entries(newCache)) {
      if (!existingCache[tileId]) {
        existingCache[tileId] = {};
      }
      for (const [nodeId, entry] of Object.entries(nodeEntries)) {
        existingCache[tileId][nodeId] = entry;
      }
    }
    resource.__cache = existingCache;
  }
  return state;
};
