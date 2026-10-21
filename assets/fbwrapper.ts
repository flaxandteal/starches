import Flatbush from "flatbush";
import { deserialize as fgbDeserialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { nearestPoint } from "@turf/nearest-point";
import { resolveFlatbushManagerWith } from './managers';
import { loadFragment } from './pagefind-fragment';
import { loadManifest, outputUrl } from './manifest';
import type { BuildManifest } from '@starches/contracts';

const NEAREST_RADIUS = 0.03;

export function ensureFlatbushLoaded() {
    // This is necessary because flatbush lazy-loads and hugo's build does not respect package.json side-effects.
    console.debug("Ensuring Flatbush");
}

export class FlatbushManager {
    __filtered__: null | false | Set<[number, number]> = null;
    __filteredWithMetadata__: null | false | Set<[number, number]> = null;
    index: Flatbush | null = null;
    locs: Array<[string, number, (string | null)?]> | null = null;
    points: Map<string, { point: [number, number]; category: string | null }> | null = null;
    bounds: null | [number, number, number, number] = null;
    totalFeatures?: number;
    manifest: BuildManifest | null = null;

    async initialize(arrayBufferLocation: string, bounds: null | [number, number, number, number] = null): Promise<boolean> {
        let flatbushJson;
        this.manifest = await loadManifest();
        try {
            const flatbushBin = await fetch(arrayBufferLocation)
            const arrayBuffer = await flatbushBin.arrayBuffer()
            this.index = Flatbush.from(arrayBuffer);

            flatbushJson = await fetch(outputUrl(this.manifest, 'spatial.ids', '/flatbush.json'));
            this.locs = await flatbushJson.json();
        } catch (e) {
            console.warn(`Could not load Flatbush: ${e}`);
            this.locs = [];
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
        if (!this.points) {
            this.points = new Map();
            const locs = this.locs ?? [];
            if (this.index && locs.length && locs.every((row) => row.length === 3)) {
                const points = this.points;
                this.index.search(this.index.minX, this.index.minY, this.index.maxX, this.index.maxY, (i, x0, y0) => {
                    points.set(locs[i][0], { point: [x0, y0], category: locs[i][2] ?? null });
                    return false;
                });
            }
        }
        return this.points.get(hash);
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
                this.__filteredWithMetadata__ = [];
                try {
                    for await (const re of fgbDeserialize(
                        outputUrl(this.manifest, 'features', '/fgb/global-assets.fgb'),
                         { minX: this.bounds[0], minY: this.bounds[1], maxX: this.bounds[2], maxY: this.bounds[3] },
                         this.handleHeader.bind(this)
                    )) {
                        // Skip features with null/invalid geometry
                        if (!re || !re.geometry) {
                            continue;
                        }
                        const hash = re.properties?.hash;
                        const slim = hash && !re.properties.meta;
                        this.__filteredWithMetadata__.push({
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
                        });
                    }
                } catch (e) {
                    console.warn('Error deserializing FGB features:', e);
                }
            }
            return this.__filteredWithMetadata__;
        } else {
            return this.__filtered__;
        }
    }

    filter(bounds: [number, number, number, number]) {
        const set = new Set(this.index.search(...bounds).map((i) => this.locs[i][0]));
        this.setFiltered(set);
        this.bounds = bounds;
    }

    async nearest(loc: [number, number], regcode: number | undefined) {
        const fg: FeatureCollection = {
            'type': 'FeatureCollection',
            'features': []
        };
        for await (const re of fgbDeserialize(
            outputUrl(this.manifest, 'features', '/fgb/global-assets.fgb'),
             { minX: loc[0] - NEAREST_RADIUS, minY: loc[1] - NEAREST_RADIUS, maxX: loc[0] + NEAREST_RADIUS, maxY: loc[1] + NEAREST_RADIUS }
        )) {
            if (!regcode || re.properties.regcode === regcode) {
                fg.features.push(re);
            }
        }
        if (fg.features.length) {
            return nearestPoint(loc, fg);
        }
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
