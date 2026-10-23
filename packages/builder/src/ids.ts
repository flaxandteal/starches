import { Asset } from "./types";

/** Throws on a duplicate slug or id, and on records without an id unless allowed (then warns). */
export function checkIdentities(assetMetadata: Asset[], allowMissingIds: boolean): void {
    const slugsSeen = new Map<string, string>();  // slug -> resourceinstanceid (for error context)
    const idsSeen = new Map<string, string>();    // resourceinstanceid -> slug (for error context)
    const duplicates: string[] = [];
    const missing: string[] = [];

    for (const asset of assetMetadata) {
        const slug = asset.slug;
        const id = asset.meta.resourceinstanceid;

        if (slug && slugsSeen.has(slug)) {
            duplicates.push(`Duplicate slug "${slug}": resources ${slugsSeen.get(slug)} and ${id}`);
        } else if (slug) {
            slugsSeen.set(slug, id);
        }

        if (id && idsSeen.has(id)) {
            duplicates.push(`Duplicate resourceinstanceid "${id}": slugs ${idsSeen.get(id)} and ${slug}`);
        } else if (id) {
            idsSeen.set(id, slug);
        } else {
            missing.push(slug);
        }
    }

    if (duplicates.length > 0) {
        throw new Error(`Uniqueness violations found:\n  ${duplicates.join('\n  ')}`);
    }
    if (missing.length > 0) {
        const message = `${missing.length} records have no resourceinstanceid: ${missing.join(", ")}. Fix them at source, or set allowMissingIds.`;
        if (!allowMissingIds) {
            throw new Error(message);
        }
        console.warn(message);
    }
}
