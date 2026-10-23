import { Asset } from '@starches/builder/types';
import { type Feature } from "geojson";
import { registriesToRegcode } from "@starches/builder/utils";
import { DEFAULT_LANGUAGE } from "@starches/builder/config";
import { IndexEntry } from "@starches/builder/types";
import { safeJsonParse } from '@starches/builder/safe-utils';

/** What `getLocations` needs from the build and from `indexes.map`. */
export interface LocationOptions {
    permittedModels: string[];
    filterNames: string[];
    category?: string;
    slimFgb?: boolean;
}

/** Strip undefined values from an object (flatgeobuf can't serialize undefined) */
function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
    return Object.fromEntries(
        Object.entries(obj).filter(([_, v]) => v !== undefined)
    ) as T;
}

/** Tags and designations plus every configured filter, as pagefind.ts lists them. */
export function buildFeatureFilters(asset: Asset, registries: string[], designations: string[], filterNames: string[]): Record<string, string[]> {
    const filters: Record<string, string[]> = { tags: registries, designations: designations };
    for (const name of filterNames) {
        filters[name] = asset.meta[name]
            ? safeJsonParse<string[]>(asset.meta[name], `asset ${asset.slug} ${name}`)
            : [];
    }
    return filters;
}

/** Global FGB properties: the full card, or with slimFgb only what the map filters on and the hash to fetch the card by. Without a Pagefind join there is no fragment, so the card is always full and carries the record id. */
export function featureProperties(asset: Asset, key: string, registries: string[], designations: string[], regcode: number | undefined, category: string | undefined, { filterNames, slimFgb }: Pick<LocationOptions, "filterNames" | "slimFgb">, joined: boolean = true): Record<string, unknown> {
    const filters = buildFeatureFilters(asset, registries, designations, filterNames);
    // flatgeobuf cannot serialize undefined, so optional properties are only set when defined
    const properties: Record<string, unknown> = joined && slimFgb
        ? { hash: key, regcode, filters }
        : {
            ...(!joined && { id: key }),
            url: `/asset/?slug=${asset.meta.slug}`,
            content: asset.content ?? null,
            language: DEFAULT_LANGUAGE ?? "en",
            regcode,
            filters,
            meta: stripUndefined(asset.meta ?? {})
        };
    if (category !== undefined) {
        properties.category = category;
    }
    return properties;
}

/** Located records keyed by Pagefind hash, or by resourceinstanceid when `hashes` is null (no Pagefind join). */
export async function getLocations(hashes: {[slug: string]: string} | null, assetMetadata: Asset[], includePrivate: boolean, options: LocationOptions): Promise<[IndexEntry, Feature][]> {
    const publicModels = options.permittedModels;
    return (await Promise.all(assetMetadata.map(async (asset: Asset) => {
        /// RMV
        if (asset.meta && asset.meta.location && (includePrivate || publicModels.includes(asset.type))) {
            {
                const loc = safeJsonParse(asset.meta.location, `asset ${asset.slug} location`);

                const registries = asset.meta.registries ? safeJsonParse<string[]>(asset.meta.registries, `asset ${asset.slug} registries`) : [];
                const designations = asset.meta.designations ? safeJsonParse<string[]>(asset.meta.designations, `asset ${asset.slug} designations`) : [];
                const categoryFilter = options.category;
                const category: string | undefined = categoryFilter && asset.meta[categoryFilter] ? safeJsonParse<string[]>(asset.meta[categoryFilter]!, `asset ${asset.slug} categories`)[0] : undefined;
                const regcode = registriesToRegcode(registries);

                const hash = hashes ? hashes[asset.meta.slug] : asset.meta.resourceinstanceid;
                if (!hash) {
                    console.warn(hashes
                        ? `Asset ${asset.meta.slug} not found in pagefind index, skipping location`
                        : `Asset ${asset.meta.slug} has no resourceinstanceid, skipping location`);
                    return undefined;
                }
                if (Array.isArray(loc) && loc.length >= 2
                    && Number.isFinite(loc[0]) && Number.isFinite(loc[1])) {
                  const properties = featureProperties(asset, hash, registries, designations, regcode, category, options, hashes !== null);
                  const feature: Feature = {
                    id: hash,
                    type: 'Feature',
                    properties,
                    geometry: {
                        type: 'Point',
                        coordinates: loc
                    }
                  };
                  const pair: [IndexEntry, Feature] = [
                      new IndexEntry(
                          loc,
                          hash,
                          regcode,
                          asset.meta.resourceinstanceid ?? null,
                          asset.meta.slug,
                          category ?? null
                      ),
                      feature
                  ];
                  return pair;
                }
            }
                // Ignore badly formed locations
        }
    }))).filter(asset => asset !== undefined);
};
