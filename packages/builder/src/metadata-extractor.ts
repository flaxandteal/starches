import { Marked } from 'marked'
import markedPlaintify from 'marked-plaintify'
import { Asset, DEFAULT_PREBUILD_PATHS } from "./types";
import type { PrebuildConfiguration, FilterConfig, FileConfig } from "./types";
import type { SlugGenerator } from "./slug-generator";
import { TemplateManager } from './templates';
import type { WarningCollector } from './warning-collector';
import { applySearchDefinition, searchDefinitionFor } from './search-definition';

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

/**
 * Resolve a dot-path that may contain numeric index segments
 * (e.g. "location_data.geometry.0.geospatial_coordinates").
 *
 * At each numeric segment N, resolves the path so far, sorts tiles
 * by sortorder, picks the Nth, and uses its tileId as filter_tile_id
 * for subsequent resolution.
 *
 * Returns the same PseudoList as getValuesAtPath.
 */
function resolveIndexedPath(wasmWrapper: any, path: string): any {
  const segments = path.replace(/^\./, '').split('.');

  // Quick check: if no numeric segments, pass straight through
  if (!segments.some(s => /^\d+$/.test(s))) {
    return wasmWrapper.getValuesAtPath(path);
  }

  const aliasSegments: string[] = [];   // accumulated alias path
  let filterTileId: string | undefined;

  for (const seg of segments) {
    if (/^\d+$/.test(seg)) {
      // Numeric index — resolve the path so far, pick the Nth tile
      const currentPath = aliasSegments.join('.');
      const list = wasmWrapper.getValuesAtPath(currentPath, filterTileId);
      const allValues = list.getAllValues?.() ?? [];

      const sorted = [...allValues].sort((a: any, b: any) => {
        const sa = a.sortorder ?? Number.MAX_SAFE_INTEGER;
        const sb = b.sortorder ?? Number.MAX_SAFE_INTEGER;
        return sa - sb;
      });

      const index = parseInt(seg, 10);
      if (index >= sorted.length) {
        throw new Error(
          `Index ${index} out of bounds for path "${currentPath}" (${sorted.length} tiles)`
        );
      }

      filterTileId = sorted[index].tileId;
      if (!filterTileId) {
        throw new Error(`Tile at index ${index} of "${currentPath}" has no tileId`);
      }
    } else {
      aliasSegments.push(seg);
    }
  }

  // Final resolution with the accumulated alias path and last filter
  return wasmWrapper.getValuesAtPath(aliasSegments.join('.'), filterTileId);
}

interface ResolvedGraphConfig {
  paths: {[key: string]: string}
  indexCharacters: number
  indexCharactersWarnOnly: boolean
  filters: FilterConfig[]
  thumbnail: {graph: string, path: string, identifier?: string[]}[]
  files: FileConfig[]
}

export class MetadataExtractor {
  config?: PrebuildConfiguration;
  slugGenerator: SlugGenerator;
  templateManager: TemplateManager;
  private warningCollector?: WarningCollector;

  constructor(slugGenerator: SlugGenerator, templateManager: TemplateManager) {
    this.slugGenerator = slugGenerator;
    this.templateManager = templateManager;
  }

  setConfig(config: PrebuildConfiguration) {
    this.config = config;
  }

  setWarningCollector(collector: WarningCollector) {
    this.warningCollector = collector;
  }

  /** Normalize a graph name for comparison: strip spaces & lowercase.
   *  This allows prebuild.json to use either the display name ("Heritage Item")
   *  or the modelClassName ("HeritageItem"). */
  private static normalizeGraphName(name: string): string {
    return name.replace(/\s+/g, '').toLowerCase();
  }

  private matchesGraph(configGraph: string, modelType: string): boolean {
    return configGraph === modelType
      || MetadataExtractor.normalizeGraphName(configGraph) === MetadataExtractor.normalizeGraphName(modelType);
  }

  private resolveGraphConfig(graphId: string, modelType: string): ResolvedGraphConfig {
    const gs = this.config?.graphSettings?.[graphId];

    const paths = gs?.paths ?? this.config?.paths ?? {};

    const indexCharacters = gs?.indexCharacters ?? this.config?.indexCharacters ?? 300;
    const indexCharactersWarnOnly = gs?.indexCharactersWarnOnly ?? this.config?.indexCharactersWarnOnly ?? false;

    // For filters: if graphSettings has filters, use those (injecting graph field).
    // Otherwise, use top-level filters that match modelType.
    let filters: FilterConfig[];
    if (gs?.filters) {
      filters = gs.filters.map(f => ({ ...f, graph: modelType }));
    } else {
      filters = (this.config?.filters ?? []).filter(f => this.matchesGraph(f.graph, modelType));
    }

    // Same replacement logic for thumbnail
    let thumbnail: {graph: string, path: string, identifier?: string[]}[];
    if (gs?.thumbnail) {
      thumbnail = gs.thumbnail.map(t => ({ ...t, graph: modelType }));
    } else {
      thumbnail = (this.config?.thumbnail ?? []).filter(t => this.matchesGraph(t.graph, modelType) || t.graph === "*");
    }

    // Same replacement logic for files
    let files: FileConfig[];
    if (gs?.files) {
      files = gs.files.map(f => ({ ...f, graph: modelType }));
    } else {
      files = (this.config?.files ?? []).filter(f => this.matchesGraph(f.graph, modelType));
    }

    return { paths, indexCharacters, indexCharactersWarnOnly, filters, thumbnail, files };
  }

  getFilesConfig(graphId: string, modelType: string): FileConfig[] {
    return this.resolveGraphConfig(graphId, modelType).files;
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
    const gc = this.resolveGraphConfig(graphId, modelType);
    const searchDef = await searchDefinitionFor(graphId);

    let displayName: string = "(unknown)"; // TODO: translate
    if (await asset.$?.getName) {
      displayName = await asset.$.getName();
    }

    const wasmWrapper = asset.$.wasmWrapper;

    const geometryPath = searchDef?.geometryPath ?? gc.paths["geometry"] ?? DEFAULT_PREBUILD_PATHS.geometry;
    let geometry: Record<string, any> | null = null;
    try {
      const geoList = resolveIndexedPath(wasmWrapper, geometryPath);
      if (geoList.totalValues > 0) {
        geometry = mapsToObjects(geoList.getValue(0)?.tileData) as Record<string, any> | null;
      }
    } catch (e) {
      this.warningCollector?.debug("geometry path not found", `${displayName}: geometry path '${geometryPath}' not found: ${e}`);
    }

    const locationPath = searchDef?.locationPath ?? gc.paths["location"] ?? DEFAULT_PREBUILD_PATHS.location;
    let location: Record<string, any> | null = null;
    try {
      const locList = resolveIndexedPath(wasmWrapper, locationPath);
      if (locList.totalValues > 0) {
        location = mapsToObjects(locList.getValue(0)?.tileData) as Record<string, any> | null;
      }
    } catch (e) {
      this.warningCollector?.debug("location path not found", `${displayName}: location path '${locationPath}' not found: ${e}`);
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

    const applied = searchDef ? await applySearchDefinition(asset, searchDef) : undefined;
    let plaintext = applied?.content;
    let rawContent: string | undefined;
    if (!searchDef?.index || !searchDef.card) {
      const template = this.templateManager.getTemplateForGraph(graphId, modelType);
      if (!template) {
        throw Error(`No template found for graph ${graphId} (${modelType})`);
      }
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
      rawContent = description || md;
    }
    if (applied && searchDef?.card) {
      const { rawContent: excerpt, ...card } = applied.meta;
      rawContent = excerpt;
      Object.assign(meta.meta, card);
    }
    if (gc.indexCharactersWarnOnly) {
      if (plaintext!.length > gc.indexCharacters) {
        console.warn(`${slug}: ${displayName} has > ${gc.indexCharacters} characters - length ${plaintext!.length}`);
      }
      meta.content = plaintext!;
    } else {
      meta.content = plaintext!.substring(0, gc.indexCharacters);
    }
    if (rawContent !== undefined) {
      meta.meta.rawContent = rawContent;
    }
    meta.meta.resourceinstanceid = asset.$.resource.resourceinstance.resourceinstanceid;

    // Extract configured filters from node data
    for (const filterConfig of searchDef?.filters ? [] : gc.filters) {
      let rawValue: any;
      if (filterConfig.dynamic) {
        // Dynamic filters use Rust path resolution for the graph portion,
        // then access ViewModel computed properties for the suffix.
        // Split at first segment that isn't a graph alias (e.g., "ancestors").
        const segments = filterConfig.path.replace(/^\./, '').split('.');
        let graphPrefix = '';
        let vmSuffix: string[] = [];
        // Try progressively shorter prefixes until getValuesAtPath succeeds
        for (let i = segments.length; i > 0; i--) {
          try {
            graphPrefix = segments.slice(0, i).join('.');
            wasmWrapper.getValuesAtPath(graphPrefix);
            vmSuffix = segments.slice(i);
            break;
          } catch {
            graphPrefix = '';
            continue;
          }
        }
        if (!graphPrefix) {
          this.warningCollector?.warn("dynamic filter had no valid graph prefix", `${displayName}: dynamic filter '${filterConfig.name}' — no valid graph prefix found in path '${filterConfig.path}'`);
        }
        if (graphPrefix) {
          const pseudoList = asset.$.getValuesAtPath(graphPrefix);
          const values: any[] = [];
          const allValues = pseudoList.getAllValues?.() ?? [];
          for (const pv of allValues) {
            let val = await pv.getValue();
            // Walk remaining ViewModel suffix
            for (const seg of vmSuffix) {
              if (val == null) break;
              if (seg === '*' && Array.isArray(val)) {
                // Expand array - flatten remaining suffix across all elements
                const rest = vmSuffix.slice(vmSuffix.indexOf(seg) + 1);
                const expanded = await Promise.all(val.map(async (v: any) => {
                  let r = await v;
                  for (const s of rest) { r = r?.[s]; r = await r; }
                  return r;
                }));
                val = expanded;
                vmSuffix = []; // consumed
                break;
              }
              val = val?.[seg];
              val = await val;
            }
            if (val != null) {
              if (Array.isArray(val)) {
                values.push(...val);
              } else {
                values.push(val);
              }
            }
          }
          rawValue = values.length === 1 ? values[0] : values.length > 0 ? values : null;
        }
      } else {
        // Non-dynamic filters: walk display-formatted JSON (zero FFI crossings)
        const source = displayAsset ?? staticAsset;
        rawValue = filterConfig.path.replace(/^\./, '').split('.').reduce(
          (v: any, k: string) => v?.[k], source
        );
      }
      let filterValue: string[];
      if (filterConfig.type === "array") {
        filterValue = Array.isArray(rawValue) ? rawValue : (rawValue ? [rawValue] : []);
      } else {
        filterValue = rawValue ? [rawValue] : [];
      }
      if (filterConfig.dynamic) {
        filterValue = filterValue.map(fv => fv && fv.toString());
      }
      meta.meta[filterConfig.name] = JSON.stringify(filterValue);
    }

    Object.assign(meta.meta, applied?.filters);

    // Thumbnail extraction via Rust path resolution
    const thumbnails = searchDef?.thumbnail ? [{ graph: modelType, ...searchDef.thumbnail }] : gc.thumbnail;
    for (const thumbConfig of thumbnails) {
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
