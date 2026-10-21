import type { RecordStage } from '../types';

/** Collects the slugs of the registries the record belongs to into `meta.registries`. */
export const registries: RecordStage = async (state) => {
  const { asset } = state;
  const registrySlugs: string[] = [];
  if (await asset.__has('record_and_registry_membership')) {
    try {
      const membership = await asset.record_and_registry_membership;
      const count = await membership.length;
      for (let i = 0; i < count; i++) {
        const entry = await membership[i];
        const registry = await entry.record_or_registry;
        if (registry) {
          const slug = await registry.getSlug();
          if (slug && !registrySlugs.includes(slug)) {
            registrySlugs.push(slug);
          }
        }
      }
    } catch { /* failed to resolve registry references */ }
  }
  if (registrySlugs.length > 0) {
    state.meta!.meta["registries"] = JSON.stringify(registrySlugs);
  }
  return state;
};
