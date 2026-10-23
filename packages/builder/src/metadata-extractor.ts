import { Marked } from 'marked'
import markedPlaintify from 'marked-plaintify'
import type { PlannedRule } from '@starches/templates';
import { resolveField, walkProperties } from '@starches/templates/runtime';
import { Asset } from "./types";
import type { PrebuildConfiguration } from "./types";
import type { SlugGenerator } from "./slug-generator";
import type { TemplateManager } from './templates';
import type { WarningCollector } from './warning-collector';
import { cardValues, firstTileId, indexText, type GraphConfig } from './search-definition';

/** Recursively convert Maps (from serde_wasm_bindgen) to plain objects. */
export function mapsToObjects(val: unknown): unknown {
  if (val instanceof Map) {
    const obj: Record<string, unknown> = {};
    for (const [k, v] of val) {
      obj[k] = mapsToObjects(v);
    }
    return obj;
  }
  if (Array.isArray(val)) {
    return val.map(mapsToObjects);
  }
  return val;
}

/** The tile data of the first value of a field, in its first tile by sortorder when it repeats; null when there is none. */
function firstTileData(asset: any, rule: PlannedRule): Record<string, any> | null {
  const tileId = firstTileId(asset, rule);
  if (tileId === null) return null;
  const list = asset.$.wasmWrapper.getValuesAtPath(rule.field.path, tileId);
  return list.totalValues > 0 ? mapsToObjects(list.getValue(0)?.tileData) as Record<string, any> | null : null;
}

/** Reads the values at a graph path (in one tile, if given), then walks the remaining view-model properties of each; duplicates are dropped. */
export async function dynamicFilterValues(asset: any, graphPrefix: string, vmSuffix: string[], tileId?: string): Promise<any[]> {
  const found = asset.$.getValuesAtPath(graphPrefix, tileId);
  const items = Array.isArray(found) ? found : found == null ? [] : [found];
  const values: any[] = [];
  for (const item of items) {
    const val = await walkProperties(item, vmSuffix);
    if (Array.isArray(val)) values.push(...val.filter(x => x != null));
    else if (val != null) values.push(val);
  }
  return [...new Set(values)];
}

/** A filter's values as meta holds them: a JSON list of strings. A rule with `then` walks view-model properties, like the old dynamic filters. */
async function filterValue(asset: any, rule: PlannedRule): Promise<string> {
  if (rule.then === undefined) {
    return JSON.stringify((await resolveField(asset, rule)).map((value) => value.text));
  }
  const tileId = firstTileId(asset, rule);
  const values = tileId === null ? [] : await dynamicFilterValues(asset, rule.field.path, ['*', ...rule.then.split('.')], tileId);
  return JSON.stringify(values.map(value => value && value.toString()));
}

export class MetadataExtractor {
  config?: PrebuildConfiguration;
  slugGenerator: SlugGenerator;
  templateManager: TemplateManager;
  private warningCollector?: WarningCollector;

  private graphConfig: (graphId: string) => GraphConfig;

  constructor(slugGenerator: SlugGenerator, templateManager: TemplateManager, graphConfig: (graphId: string) => GraphConfig) {
    this.slugGenerator = slugGenerator;
    this.templateManager = templateManager;
    this.graphConfig = graphConfig;
  }

  setConfig(config: PrebuildConfiguration) {
    this.config = config;
  }

  setWarningCollector(collector: WarningCollector) {
    this.warningCollector = collector;
  }

  async getMeta(asset: any, staticAsset: any, prefix: string | undefined, includePrivate: boolean, displayAsset?: any): Promise<Asset> {
    /**
     * getMeta will use the staticAsset where possible, but that _can_ be dynamic (i.e. raw asset) if you have
     * not already serialized.
     *
     * If displayAsset is provided, it will be used for template rendering (has display-friendly strings).
     * Otherwise staticAsset is used for both data extraction and templates.
     */
    const modelType = asset.__.wkrm.modelClassName;
    const graphId = asset.__.wkrm.graphId;
    const gc = this.graphConfig(graphId);

    let displayName: string = "(unknown)"; // TODO: translate
    if (await asset.$?.getName) {
      displayName = await asset.$.getName();
    }

    const wasmWrapper = asset.$.wasmWrapper;

    let geometry: Record<string, any> | null = null;
    try {
      if (gc.geometry) geometry = firstTileData(asset, gc.geometry);
    } catch (e) {
      this.warningCollector?.debug("geometry path not found", `${displayName}: geometry path '${gc.geometry!.field.path}' not found: ${e}`);
    }

    let location: Record<string, any> | null = null;
    try {
      if (gc.location) location = firstTileData(asset, gc.location);
    } catch (e) {
      this.warningCollector?.debug("location path not found", `${displayName}: location path '${gc.location!.field.path}' not found: ${e}`);
    }
    location = location || geometry;

    let polygon;
    if (location) {
      if (location["features"]) {
        const polygons = [];
        for (const feature of location["features"]) {
          if (feature?.geometry?.coordinates) {
            polygons.push(feature["geometry"]["coordinates"]);
          }
        }
        polygon = polygons.flat();
      } else if (location["coordinates"]) {
        polygon = location["coordinates"];
      }
    }
    if (polygon) {
      if (Array.isArray(polygon[0])) {
        let ring = polygon[0];
        // Detect nesting level: is ring a coordinate pair [lng, lat] or a ring [[lng,lat], ...]?
        if (typeof ring[0] === 'number') {
          // polygon is already [[lng,lat], [lng,lat], ...] — use it directly as the ring
          ring = polygon;
        } else if (Array.isArray(ring[0][0])) {
          // Multi-ring or multi-polygon: flatten one level
          ring = ring.flat();
        }
        const centre = ring.reduce((c: Array<number>, p: Array<number>) => {
          c[0] += p[0] / ring.length;
          c[1] += p[1] / ring.length;
          return c;
        }, [0, 0]);
        location = {
          "features": [{
            "geometry": {
              "type": "Point",
              "coordinates": centre
            }
          }]
        }
      }
    }
    if (location && location["features"] && location["features"][0]) {
      location = location.features[0].geometry?.coordinates;
    } else if (location && location["coordinates"]) {
      location = location["coordinates"];
    } else {
      location = null;
    }

    const slug = asset.$.resource.resourceinstance?.descriptors?.slug
      || await this.slugGenerator.toSlug(displayName, asset, prefix);
    if (geometry && this.config?.maxGeometryStringLength && JSON.stringify(geometry).length > this.config.maxGeometryStringLength) {
      geometry = location;
    }
    const meta = new Asset(
      staticAsset.id,
      graphId,
      geometry,
      location,
      displayName,
      slug,
      "",
      modelType,
      (asset.$.resource.scopes || []).map((s: string) => includePrivate && s === "public" ? "mixed" : s)
    );
    meta.meta["registries"] = "[]";

    const card = gc.card ? await cardValues(asset, gc.card) : undefined;
    let plaintext = gc.text.index ? await indexText(asset, gc.text.index) : undefined;
    const excerpt = card?.rawContent;
    let rawContent: string | undefined = excerpt;
    if (!gc.text.index || !excerpt) {
      const template = gc.text.template ? this.templateManager.getTemplate(gc.text.template) : undefined;
      if (!template && !gc.text.index) {
        throw Error(`No template found for graph ${graphId} (${modelType})`);
      }
      if (template) {
        // Use displayAsset for templates if provided (has display-friendly strings),
        // otherwise fall back to staticAsset
        const templateData = displayAsset ?? staticAsset;

        const md = await template({ type: modelType, title: meta.meta.title, ha: templateData }, {
          allowProtoPropertiesByDefault: true,
          allowProtoMethodsByDefault: true,
        });
        const [indexOnly, description] = md.split('$$$');
        plaintext ??= (await new Marked({ gfm: true })
          .use(markedPlaintify())
          .parse(indexOnly))
          .replace("\n", " ");
        rawContent ||= description || md;
      } else {
        rawContent ||= "";
      }
    }
    if (card) {
      const { rawContent: _excerpt, ...fields } = card;
      Object.assign(meta.meta, fields);
    }
    if (gc.text.warnOnly) {
      if (plaintext!.length > gc.text.characters) {
        console.warn(`${slug}: ${displayName} has > ${gc.text.characters} characters - length ${plaintext!.length}`);
      }
      meta.content = plaintext!;
    } else {
      meta.content = plaintext!.substring(0, gc.text.characters);
    }
    if (rawContent !== undefined) {
      meta.meta.rawContent = rawContent;
    }
    meta.meta.resourceinstanceid = asset.$.resource.resourceinstance.resourceinstanceid;

    if (gc.designations) {
      meta.meta.designations = JSON.stringify((await resolveField(asset, gc.designations)).map((value) => value.text));
    }
    for (const [name, rule] of Object.entries(gc.filters)) {
      meta.meta[name] = await filterValue(asset, rule);
    }

    // Thumbnail extraction via Rust path resolution
    const thumbConfig = gc.thumbnail;
    if (thumbConfig) {
      try {
        // Try thumbnail variant first, then fall back to the main file-list node
        let thumbList;
        try {
          thumbList = wasmWrapper.getValuesAtPath(thumbConfig.path + '._.thumbnail');
        } catch {
          // No thumbnail variant - fall back to the file-list node itself
          try {
            thumbList = wasmWrapper.getValuesAtPath(thumbConfig.path);
          } catch (e2) {
            throw new Error(`Neither thumbnail variant nor main path resolved: ${e2}`);
          }
        }
        const thumbValues = thumbList.getAllValues?.() ?? [];

        // Build a tileId -> visibility labels map for identifier matching.
        // visibility is a sibling node on the same tile, so we query without
        // a tileId filter and group by tileId.
        let visibilityByTileId: Map<string, string[]> | undefined;
        if (thumbConfig.identifier?.length) {
          visibilityByTileId = new Map();
          try {
            const allVisList = wasmWrapper.getValuesAtPath(thumbConfig.path + '.visibility');
            for (const visPv of (allVisList.getAllValues?.() ?? [])) {
              const visData = mapsToObjects(visPv.tileData);
              const labels: string[] = [];
              const items = Array.isArray(visData) ? visData : (visData ? [visData] : []);
              for (const item of items) {
                if (typeof item === 'string') {
                  labels.push(item);
                } else if (item?.labels) {
                  for (const l of (Array.isArray(item.labels) ? item.labels : [item.labels])) {
                    if (l?.value) labels.push(l.value);
                  }
                }
              }
              if (labels.length > 0) {
                visibilityByTileId.set(visPv.tileId, labels);
              }
            }
          } catch (e) {
            this.warningCollector?.warn("visibility path not found", `${displayName}: visibility path for thumbnail identifier not found: ${e}`);
          }
        }

        // Collect candidate thumbnails, preferring those matching identifier
        let fallbackThumb: { url: string; tileId: string } | null = null;
        let matchedThumb: { url: string; tileId: string } | null = null;

        for (const thumbPv of thumbValues) {
          const td = mapsToObjects(thumbPv.tileData) as Record<string, any> | null;
          const entries = Array.isArray(td) ? td : (td ? [td] : []);
          const firstEntry = entries[0];
          const url = firstEntry?.url;
          const index = firstEntry?.index ?? 0;
          if (url && Number.isInteger(index)) {
            if (!fallbackThumb) {
              fallbackThumb = { url, tileId: thumbPv.tileId };
            }

            // If identifier is configured, check the visibility sibling via the pre-built map
            if (thumbConfig.identifier?.length && !matchedThumb) {
              const tileVisLabels = visibilityByTileId?.get(thumbPv.tileId);
              if (tileVisLabels?.some(vl => thumbConfig.identifier!.includes(vl))) {
                matchedThumb = { url, tileId: thumbPv.tileId };
              }
            }

            // If no identifier configured, use first valid image
            if (!thumbConfig.identifier?.length) {
              matchedThumb = { url, tileId: thumbPv.tileId };
            }

            if (matchedThumb) break;
          }
        }

        const chosen = matchedThumb || fallbackThumb;
        if (chosen) {
          meta.meta.thumbnailUrl = chosen.url;
          // Get alt_text from sibling - filter by parent tile
          try {
            const altList = wasmWrapper.getValuesAtPath(
              thumbConfig.path + '.alt_text',
              chosen.tileId
            );
            if (altList.totalValues > 0) {
              meta.meta.thumbnailAltText = mapsToObjects(altList.getValue(0)?.tileData) || '';
            }
          } catch (e) {
            this.warningCollector?.debug("alt text path not found", `${displayName}: alt_text path not found for thumbnail: ${e}`);
          }
        }
      } catch (e) {
        this.warningCollector?.warn("thumbnail path not found", `${displayName}: thumbnail path '${thumbConfig.path}' not found: ${e}`);
      }
    }
    return meta;
  }
}
