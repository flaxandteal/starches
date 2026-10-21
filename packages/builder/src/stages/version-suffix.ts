import type { RecordStage } from '../types';

export const VERSION_SUFFIX_STRIPPED = 'version suffix stripped from name';
const VERSION_SUFFIX_RE = /\s+\d+\.\d+$/;

/**
 * Strips version suffixes (e.g. " 3.0") from resource names in the serialised record.
 * The graph export lacks descriptor_types, so descriptors cannot be recomputed from tiles;
 * the suffix comes from the Arches descriptor template and is baked into
 * resourceinstance.name. Exporting descriptor_types in the graph JSON would fix this properly.
 */
export const versionSuffix: RecordStage = async (state, ctx) => {
  const parsed = JSON.parse(state.serial!);
  const riName: string | undefined = parsed.resourceinstance?.name;
  if (riName && VERSION_SUFFIX_RE.test(riName)) {
    const stripped = riName.replace(VERSION_SUFFIX_RE, '');
    parsed.resourceinstance.name = stripped;
    if (parsed.resourceinstance.descriptors?.name) {
      parsed.resourceinstance.descriptors.name = stripped;
    }
    state.meta!.meta.title = stripped;
    state.serial = JSON.stringify(parsed, null, ctx.minify ? undefined : 2);
    ctx.warn(VERSION_SUFFIX_STRIPPED);
  }
  return state;
};
