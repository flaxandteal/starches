import type { RecordStage } from '../types';

export const DESCRIPTOR_FAILED = 'descriptor recomputation failed';

/** Recomputes the name and descriptors from the tiles when the export has no name; false if the wasm call threw. */
export function applyDescriptors(resource: any, wasmWrapper: any): boolean {
  if (!wasmWrapper || typeof wasmWrapper.getDescriptors !== 'function') return true;
  // Arches' stored name is what Arches shows; recomputing can pick a different name tile.
  if (resource.resourceinstance?.descriptors?.name || resource.resourceinstance?.name) return true;
  try {
    const descriptors = wasmWrapper.getDescriptors(true);
    if (descriptors && Object.keys(descriptors).length > 0) {
      if (descriptors.name) {
        resource.resourceinstance.name = descriptors.name;
      }
      resource.resourceinstance.descriptors = {
        name: descriptors.name || null,
        description: descriptors.description || null,
        slug: descriptors.slug || null,
        map_popup: descriptors.map_popup || null,
      };
    }
    return true;
  } catch (e) {
    return false;
  }
}

/** Takes the tiles back from the wrapper (tiles are immutable from here) and recomputes the descriptors. */
export const descriptors: RecordStage = async (state, ctx) => {
  const wasmWrapper = state.asset.$.wasmWrapper;
  if (wasmWrapper && typeof wasmWrapper.exportTilesJson === 'function') {
    state.resource.tiles = JSON.parse(wasmWrapper.exportTilesJson());
  }
  if (!applyDescriptors(state.resource, wasmWrapper)) {
    ctx.warn(DESCRIPTOR_FAILED);
  }
  return state;
};
