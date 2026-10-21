import { assetFunctions } from '../assets';
import { mapsToObjects } from '../metadata-extractor';
import type { FileConfig, RecordStage } from '../types';

/**
 * Set tile data for a node via the instance wrapper.
 * Both WASM and NAPI wrappers now expose setTileDataForNode directly.
 * The wrapper's tile store is what getValuesAtPath / forJson read from,
 * so mutations must go through it (not the StaticResource, which holds
 * an independent clone in WASM mode).
 */
export function setTileDataForNode(_resource: any, wasmWrapper: any, tileId: string, nodeId: string, value: any): boolean {
  if (typeof wasmWrapper.setTileDataForNode !== 'function') {
    throw new Error('setTileDataForNode not available on instance wrapper — is the backend module up to date?');
  }
  return wasmWrapper.setTileDataForNode(tileId, nodeId, value);
}

function getFilesConfig(state: { graphId: string, asset: any }): FileConfig[] {
  return assetFunctions.getFilesConfig(state.graphId, state.asset.__.wkrm.modelClassName);
}

/** Rewrites file-list URLs and variants from `filesConfig`, before forJson/getMeta so they propagate to thumbnails etc. */
export const fileUrls: RecordStage = async (state) => {
  const filesConfig = getFilesConfig(state);
  const resource = state.resource;
  if (filesConfig.length > 0 && resource.tiles) {
    const wasmWrapper = state.asset.$.wasmWrapper;

    for (const fileConfig of filesConfig) {
      const prefix = fileConfig.prefix.endsWith('/') ? fileConfig.prefix : fileConfig.prefix + '/';

      // getValuesAtPath resolves path entirely in Rust — one FFI call, no async ViewModel walk.
      // Returns PseudoList with tileId, nodeId, tileData on each entry.
      let pseudoList;
      try {
        pseudoList = wasmWrapper.getValuesAtPath(fileConfig.node);
      } catch (e) {
        console.warn(`[files] Could not resolve path "${fileConfig.node}": ${e}`);
        continue;
      }

      const count = pseudoList.totalValues;
      if (count === 0) continue;

      // Resolve variants as children of the file node (e.g. .images.thumbnail)
      const nodePath = fileConfig.node.replace(/^\./, '');

      // Resolve variants via getValuesAtPath too — indexed by tileId for matching
      const variantData: Array<{ sizeDir: string; byTile: Map<string, { nodeId: string; tileData: any }> }> = [];
      if (fileConfig.variants) {
        for (const [alias, sizeDir] of Object.entries(fileConfig.variants)) {
          const variantPath = `.${nodePath}.${alias}`;
          try {
            const varPseudoList = wasmWrapper.getValuesAtPath(variantPath);
            const byTile = new Map<string, { nodeId: string; tileData: any }>();
            const varCount = varPseudoList.totalValues;
            for (let j = 0; j < varCount; j++) {
              const varEntry = varPseudoList.getValue(j);
              const varTileId = varEntry.tileId;
              if (varTileId) {
                byTile.set(varTileId, { nodeId: varEntry.nodeId, tileData: varEntry.tileData });
              }
            }
            variantData.push({ sizeDir, byTile });
          } catch (e) {
            console.warn(`[files] Could not resolve variant path "${variantPath}": ${e}`);
          }
        }
      }

      for (let i = 0; i < count; i++) {
        const pv = pseudoList.getValue(i);
        const tileId = pv.tileId;
        const nodeId = pv.nodeId;
        let fileList = pv.tileData;

        if (fileList instanceof Map) {
          fileList = [fileList];
        }
        if (!tileId || !Array.isArray(fileList) || fileList.length !== 1) continue;
        const entry = mapsToObjects(fileList[0]) as any;
        if (!entry?.name) continue;
        // Skip rewrite if matchUrlPrefix is set and the existing URL doesn't match
        const name = encodeURI(entry.name);
        if (fileConfig.matchUrlPrefix) {
          if (!entry.url || !entry.url.startsWith(fileConfig.matchUrlPrefix)) {
            continue;
          }
          entry.url = prefix + entry.url.substr(fileConfig.matchUrlPrefix.length + 1);
        } else {
          entry.url = prefix + name;
        }

        // Inject variant URLs directly into the file-list entry (no graph nodes needed)
        if (fileConfig.variants) {
          const previewDir = fileConfig.variants['preview'];
          const thumbnailDir = fileConfig.variants['thumbnail'];
          if (previewDir) {
            entry.previewUrl = prefix + previewDir + '/' + name;
          }
          if (thumbnailDir) {
            entry.thumbnailUrl = prefix + thumbnailDir + '/' + name;
          }
        }

        setTileDataForNode(resource, wasmWrapper, tileId, nodeId, [entry]);

        // Rewrite variant URLs on the same tile (for graphs that still have variant nodes)
        for (const { sizeDir, byTile } of variantData) {
          const varInfo = byTile.get(tileId);
          if (!varInfo) continue;
          const variantList = varInfo.tileData;
          if (!Array.isArray(variantList)) continue;
          const converted = variantList.map((v: unknown) => {
            const obj = mapsToObjects(v) as any;
            obj.url = prefix + sizeDir + '/' + name;
            return obj;
          });
          setTileDataForNode(resource, wasmWrapper, tileId, varInfo.nodeId, converted);
        }
      }
    }
  }
  return state;
};

/** Points `thumbnailUrl` at the thumbnail variant: getMeta reads from the stale ViewModel cache, so it is rewritten with the same prefix/variant logic. */
export const thumbnailUrl: RecordStage = async (state) => {
  const filesConfig = getFilesConfig(state);
  const meta = state.meta!;
  if (filesConfig.length > 0 && meta.meta.thumbnailUrl) {
    const oldUrl: string = meta.meta.thumbnailUrl;
    const filename = oldUrl.split('/').pop();
    if (filename) {
      for (const fileConfig of filesConfig) {
        const thumbnailSizeDir = fileConfig.variants?.['thumbnail'];
        if (!thumbnailSizeDir) continue;
        // Skip if matchUrlPrefix is set and the existing thumbnail URL doesn't match
        if (fileConfig.matchUrlPrefix && !oldUrl.startsWith(fileConfig.matchUrlPrefix)) continue;
        const prefix = fileConfig.prefix.endsWith('/') ? fileConfig.prefix : fileConfig.prefix + '/';
        meta.meta.thumbnailUrl = prefix + thumbnailSizeDir + '/' + filename;
        break;
      }
    }
  }
  return state;
};
