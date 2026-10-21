import { createSpatial, loadSpatial } from '@starches/core/spatial';
import type { Spatial } from '@starches/core/spatial';
import { resolveFlatbushManagerWith } from './managers';
import { loadFragment } from './pagefind-fragment';
import { loadManifest, outputUrl } from './manifest';

export function ensureFlatbushLoaded() {
    // This is necessary because flatbush lazy-loads and hugo's build does not respect package.json side-effects.
    console.debug("Ensuring Flatbush");
}

export class FlatbushManager {
    __filtered__: null | false | Set<[number, number]> = null;
    __filteredWithMetadata__: null | false | Set<[number, number]> = null;
    spatial: Spatial | null = null;
    bounds: null | [number, number, number, number] = null;
    totalFeatures?: number;

    async initialize(arrayBufferLocation: string, bounds: null | [number, number, number, number] = null): Promise<boolean> {
        const manifest = await loadManifest();
        const featuresUrl = outputUrl(manifest, 'features', '/fgb/global-assets.fgb');
        const loaded = await loadSpatial({
            indexUrl: arrayBufferLocation,
            rowsUrl: outputUrl(manifest, 'spatial.ids', '/flatbush.json'),
            featuresUrl,
            fetch: (...args) => fetch(...args),
        });
        // nearest() reads only the FGB, so it keeps working when the index failed to load.
        this.spatial = loaded ?? createSpatial(null, [], featuresUrl);
        if (!loaded) {
            this.setFiltered(null);
            return false;
        }
        if (bounds) {
            this.filter(bounds);
        } else {
            this.setFiltered(null);
        }

        return true;
    }

    /** Point and icon category for a Pagefind hash, from the loaded index; undefined for an old two-column flatbush.json. */
    pointOf(hash: string): { point: [number, number]; category: string | null } | undefined {
        return this.spatial?.pointOf(hash);
    }

    handleHeader(headerMeta) {
        this.totalFeatures = headerMeta.featuresCount;
    }

    async getFiltered(withMetadata?: boolean) {
        if (withMetadata) {
            if (!this.__filteredWithMetadata__) {
                if (!this.bounds) {
                    return null;
                }
                const records = await this.spatial?.inBounds(this.bounds, this.handleHeader.bind(this)) ?? [];
                this.__filteredWithMetadata__ = records.map((re) => {
                    const hash = re.hash;
                    const slim = hash && !re.properties.meta;
                    return {
                        // Needs corrected to the hash
                        id: hash ?? re.id,
                        excerpt: slim ? '' : re.properties.content,
                        filters: re.properties?.filters,
                        data: async () => {
                            if (slim) {
                                const fragment = await loadFragment(hash);
                                return { ...fragment, excerpt: fragment.content || '' };
                            }
                            const data = {};
                            Object.assign(data, re.properties);
                            data.excerpt = re.properties.content || '';
                            return data;
                        }
                    };
                });
            }
            return this.__filteredWithMetadata__;
        } else {
            return this.__filtered__;
        }
    }

    filter(bounds: [number, number, number, number]) {
        this.setFiltered(this.spatial.idsInBounds(bounds));
        this.bounds = bounds;
    }

    async nearest(loc: [number, number], regcode: number | undefined) {
        return this.spatial.nearest(loc, regcode);
    }

    setFiltered(val) {
        if (!val) {
            this.bounds = null;
        }
        let filterWarning = document.getElementById("filter-warning");
        if (val) {
            filterWarning.classList.add("filter-warning-visible");
            filterWarning.classList.remove("filter-warning-hidden");
        } else {
            filterWarning.classList.add("filter-warning-hidden");
            filterWarning.classList.remove("filter-warning-visible");
        }
        this.__filtered__ = val;
        this.__filteredWithMetadata__ = null;
    }
};

window.addEventListener('DOMContentLoaded', async (event) => {
  // TODO: check if there is a realistic race condition
  const flatbushManager = new FlatbushManager();
  const spatialUrl = outputUrl(await loadManifest(), 'spatial', '/flatbush.bin');
  if (await flatbushManager.initialize(spatialUrl)) {
      resolveFlatbushManagerWith(flatbushManager);
  } else {
      resolveFlatbushManagerWith(undefined);
  }
});
