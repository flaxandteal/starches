import type { RecordStage } from '../types';

/** Drops soft-deleted HeritageAssets; other models have no soft deletion, so we warn once and keep them. */
export const softDelete: RecordStage = async (state, ctx) => {
  const modelClassName = state.asset.__.wkrm.modelClassName;
  if (modelClassName !== "HeritageAsset") {
    if (!ctx.shared.warnedNoSoftDelete) {
      console.warn("No soft deletion, assuming all present", modelClassName)
    }
    ctx.shared.warnedNoSoftDelete = true;
    return state;
  }
  if (await state.asset.soft_deleted) {
    state.span.setAttribute('asset.soft_deleted', true);
    return null;
  }
  return state;
};
