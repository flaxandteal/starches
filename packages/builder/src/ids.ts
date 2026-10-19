import fs from "fs";
import path from "path";

import { Asset, IndexEntry } from "./types";
import { registriesToRegcode } from "./utils";
import { safeJsonParse } from "./safe-utils";

export type IdsEntry = [hash: string, id: string | null, slug: string, regcode: number];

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

/** One entry per indexed record: the located ones in flatbush item order, then the rest by slug. */
export function idsEntries(locations: [IndexEntry, unknown][], assetMetadata: Asset[], hashes: {[slug: string]: string}): IdsEntry[] {
    const entries: IdsEntry[] = locations.map(([loc]) => [loc.hash, loc.id, loc.slug, loc.regcode]);
    const located = new Set(locations.map(([loc]) => loc.slug));
    const rest: IdsEntry[] = [];
    for (const asset of assetMetadata) {
        const slug = asset.meta.slug;
        if (located.has(slug) || !hashes[slug]) continue;
        const registries = asset.meta.registries ? safeJsonParse<string[]>(asset.meta.registries, `asset ${slug} registries`) : [];
        rest.push([hashes[slug], asset.meta.resourceinstanceid ?? null, slug, registriesToRegcode(registries)]);
    }
    rest.sort((a, b) => a[2].localeCompare(b[2]));
    return entries.concat(rest);
}

/** Writes the build-scoped hash to id mapping; hashes are valid only within this build. */
export async function writeIds(outputDir: string, entries: IdsEntry[]): Promise<void> {
    await fs.promises.writeFile(path.join(outputDir, "ids.json"), JSON.stringify(entries));
}
