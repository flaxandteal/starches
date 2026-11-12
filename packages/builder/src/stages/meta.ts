import { version, tracing } from 'alizarin/inline';
import { brand } from '@starches/contracts';
import { assetFunctions } from '../assets';
import { safeJsonParse } from '@starches/contracts/node';
import type { RecordStage } from '../types';

const tracer = tracing.getTracer(`${brand.slug}-builder`, version);

/** Builds the search/map metadata from the instance's JSON. */
export const loadMeta: RecordStage = async (state, ctx) => {
  const staticAsset = await tracer.startActiveSpan('forJson', async () => {
    return await state.asset.forJson(true);
  });

  state.meta = await tracer.startActiveSpan('getMeta', async () => {
    return await assetFunctions.getMeta(state.asset, staticAsset.root, ctx.resourcePrefix, ctx.includePrivate);
  });
  return state;
};

const replacer = function (_: string, value: any) {
  if (value instanceof Map) {
    return Object.fromEntries(value);
  } else if (value && typeof value === 'object' && value.__wbg_ptr) {
    return value.toJSON();
  }
  return value;
}

/** Attaches the metadata to the resource and serialises it. Must follow related-cache, or the key order changes. */
export const attachMeta: RecordStage = async (state, ctx) => {
  const { resource, meta } = state;
  resource.__scopes = resource.__scopes || safeJsonParse(meta!.meta.scopes, 'resource scopes');
  resource.metadata = meta!.meta;
  state.serial = JSON.stringify(resource, replacer, ctx.minify ? undefined : 2);
  return state;
};
