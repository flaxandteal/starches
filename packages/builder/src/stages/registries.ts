import { slugify } from 'alizarin/inline';
import { assetFunctions } from '../assets';
import type { RecordStage } from '../types';

/** Collects the graph's `registries` field into `meta.registries` as slugs: a linked record's own slug, or the slugified value. */
export const registries: RecordStage = async (state) => {
  const rule = assetFunctions.graphConfig(state.graphId).registries;
  if (!rule) return state;
  const registrySlugs: string[] = [];
  try {
    for (const found of state.asset.$.getValuesAtPath(rule.field.path)) {
      const value = await found;
      for (const entry of Array.isArray(value) ? value : [value]) {
        const registry = await entry;
        if (registry === null || registry === undefined) continue;
        const slug = typeof registry.getSlug === 'function' ? await registry.getSlug() : slugify(String(registry));
        if (slug && !registrySlugs.includes(slug)) {
          registrySlugs.push(slug);
        }
      }
    }
  } catch { /* failed to resolve registry references */ }
  if (registrySlugs.length > 0) {
    state.meta!.meta["registries"] = JSON.stringify(registrySlugs);
  }
  return state;
};
