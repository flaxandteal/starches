import type { CoreApi } from '@starches/contracts/runtime';
import { createSpatial, loadSpatial } from './spatial.js';
import type { Spatial } from './spatial.js';
import { createViewport } from './viewport.js';
import type { Viewport } from './viewport.js';
import type { MapHost } from '../element/host.js';

export class FlatbushManager {
    private _spatial: Spatial | null = null;
    private viewport: Viewport | null = null;
    private mapped: { source: unknown; records: any[] } | null = null;
    totalFeatures?: number;

    constructor(private instance: CoreApi, private host: MapHost) {}

    get spatial(): Spatial | null {
        return this._spatial;
    }

    set spatial(spatial: Spatial | null) {
        this._spatial = spatial;
        this.viewport = spatial && createViewport(spatial, (name, bbox) => this.instance.emit(name, bbox));
    }

    get bounds(): [number, number, number, number] | null {
        return this.viewport?.bounds ?? null;
    }

    get __filtered__() {
        return this.viewport?.ids() ?? null;
    }

    async initialize(arrayBufferLocation: string, bounds: null | [number, number, number, number] = null): Promise<boolean> {
        const featuresUrl = await this.host.outputUrl('features', '/fgb/global-assets.fgb');
        const loaded = await loadSpatial({
            indexUrl: arrayBufferLocation,
            rowsUrl: await this.host.outputUrl('spatial.ids', '/flatbush.json'),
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

    /** Point and icon category for a row key (Pagefind hash or record id, as built), from the loaded index; undefined for an old two-column flatbush.json. */
    pointOf(key: string): { point: [number, number]; category: string | null } | undefined {
        return this.spatial?.pointOf(key);
    }

    handleHeader(headerMeta: { featuresCount: number }) {
        this.totalFeatures = headerMeta.featuresCount;
    }

    async getFiltered(withMetadata?: boolean) {
        if (!withMetadata) {
            return this.__filtered__;
        }
        const source = await this.viewport?.records(this.handleHeader.bind(this));
        if (!source) {
            return null;
        }
        if (this.mapped?.source !== source) {
            this.mapped = { source, records: source.map((re) => {
                const hash = re.hash;
                const slim = hash && !re.properties.meta;
                return {
                    // The FGB feature id does not survive the round trip, so the key comes from the properties.
                    id: hash ?? re.properties?.id ?? re.id,
                    excerpt: slim ? '' : re.properties.content,
                    filters: re.properties?.filters,
                    data: async () => {
                        if (slim) {
                            const card = await this.host.cards.get(hash);
                            return { url: card.url, meta: card, excerpt: card.rawContent || '' };
                        }
                        const data: Record<string, any> = {};
                        Object.assign(data, re.properties);
                        data.excerpt = re.properties.content || '';
                        return data;
                    }
                };
            }) };
        }
        return this.mapped.records;
    }

    filter(bounds: [number, number, number, number]) {
        this.showWarning(true);
        this.viewport!.setBounds(bounds);
    }

    async nearest(loc: [number, number], regcode: number | undefined) {
        return this.spatial!.nearest(loc, regcode);
    }

    /** Applies a limit: null for none, false for off, a Set for nothing in view (a bbox limit goes through filter). */
    setFiltered(val: null | false | Set<string>) {
        this.showWarning(!!val);
        if (val === null) this.viewport?.clear();
        else if (val === false) this.viewport?.disable();
        else this.viewport?.setEmpty();
    }

    private showWarning(visible: boolean) {
        const filterWarning = document.getElementById("filter-warning")!;
        filterWarning.classList.toggle("filter-warning-visible", visible);
        filterWarning.classList.toggle("filter-warning-hidden", !visible);
    }
};
