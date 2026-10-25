# Configuration Reference

This page covers all configuration files used by a {{ product }} instance.

## Hugo Configuration (`hugo.yaml`)

The main Hugo configuration file. Key settings:

```yaml
baseURL: '/'
languageCode: 'en-gb'
title: 'Heritage Register'
publishDir: "docs"

params:
  version: "0.3.8"
  environment: "uat"          # uat | production
  pagefind:
    useCustomInput: true      # Use custom search input (not Pagefind default)

markup:
  goldmark:
    renderer:
      unsafe: true            # Allow raw HTML in markdown

module:
  imports:
    - path: 'github.com/flaxandteal/hugo-theme-qld-design-system'
    - path: 'github.com/flaxandteal/starches'
  mounts:
    - source: static
      target: static
    - source: node_modules/alizarin/dist/alizarin_bg.wasm
      target: static/wasm/alizarin_bg.wasm

security:
  funcs:
    getenv:
      - '^BLOB_'
      - '^HUGO_'
```

### Key Settings

- **`publishDir`** — Output directory for the built site. Set to `docs` by default.
- **`module.imports`** — Hugo modules to import. This is where you add your theme and the starches module.
- **`module.mounts`** — Mount points map source files into Hugo's virtual filesystem. The alizarin WASM binary must be mounted to `static/wasm/`.
- **`security.funcs.getenv`** — Allowlisted environment variable prefixes that Hugo templates can read.

## Site config block

Every {{ product }} page carries one `<script type="application/json" id="{{ product_slug }}-config">` block with the merged site and page config. The page scripts read it on load, map older and Hugo-lowercased key names onto the canonical ones, and fill in defaults. The keys are described in [Config schema](reference-config-schema.md).

Set config in a `{{ product_slug }}:` block under `params` in `hugo.yaml`, and override it per page in front matter under the same name:

```yaml
params:
  {{ product_slug }}:
    minSearchZoom: 12
    map:
      defaultBasemap: osm
      basemaps: [osm]
```

Map features are switched on under `map.features`, keyed by name. Without the key, `draw` (polygon selection), `basemapSwitcher` and `overlayToggles` are on. `geolocate` (the locate-me button, with an optional `maxZoom`) and `layerOnZoom` (a flat asset layer when zoomed out) are off unless listed. Setting the key replaces the list, so name every feature you want; `features: {}` turns all off. A bookmarked `selectionPolygon` still filters results with drawing off. The code stays in the map bundle either way.

```yaml
params:
  {{ product_slug }}:
    map:
      features: { draw: {}, basemapSwitcher: {}, geolocate: {} }
```

`map.options` is passed to MapLibre's `Map` over {{ product }}'s defaults, so a site can set `maxZoom`, `minZoom`, `maxBounds`, `dragRotate`, `scrollZoom`, `attributionControl`, `fadeDuration` (0 unless set), `renderWorldCopies` and the other MapLibre map options that can be written as config. The page sets `container`, `style` (from `map.basemaps`), `center`, `zoom`, `bearing`, `pitch` (from `map.pitch`) and `bounds` itself; the map ignores those with a warning naming where each comes from. `map.plugins` adds the site's own map features: see [Add a MapLibre plugin to your site](howto-add-a-basemap-or-overlay.md#add-a-maplibre-plugin-to-your-site).

```yaml
params:
  {{ product_slug }}:
    map:
      options: { maxZoom: 18, dragRotate: false }
```

```yaml
---
title: Map
{{ product_slug }}:
  maxMapPoints: 500
---
```

Every result the spatial index can place is drawn and listed. `maxMapPoints` (default 300) limits only the results the index cannot place, each of which costs a fragment fetch.

While the map is dragged or zoomed, markers and the result list update at most every `map.moveSearchMs` milliseconds (default 150), and once more when the move ends, including any glide after the release.

Merge order, lowest to highest: the legacy params keys (`search_config`, `map_config`, `map_api_keys`, `map_icons`, `node_config`, `default_show_full_asset`, `ros_madair`, `carousel`, `is_production`), then the site block, then the page block. Page keys win over site keys, and nested maps merge key by key. A canonical key beats its legacy equivalent.

The legacy params keys, and the `{{ product_slug }}_config` key, still work and are mapped to their canonical names by the Hugo adapter (`adapters/hugo/config`), which also restores the camelCase of keys Hugo lowercases and turns the strings `"true"` and `"false"` into booleans. Pages built before the block existed, which carry config in a `data-config` attribute or a window global, still load but log a deprecation warning in development.

The browser does not check values, only key names. An unknown key is logged as `config: <path>: unknown key` in development and never stops the page. To check values before publishing, run `node scripts/validate-site-config.mjs <file>` on the merged config as JSON (for example from `hugo config --format json`); it prints each problem with its key path and exits 1 on errors.

A theme that overrides a page partial must include the config partial, `{{ '{{ partial (printf "%s/config.html" site.Data.brand.slug) . }}' }}`, so the page still gets its block.

## Moving off template params

The page bundles (`asset`, `asset-list`, `map`, `graph-detail`, `pagefind`) no longer import Hugo's `@params`. They read the site config block, so the legacy params keys map to canonical keys:

| Legacy params key | Canonical key |
|-------------------|---------------|
| `default_show_full_asset` | `asset.defaultShowFull` |
| `node_config.collapsednodes` | `asset.collapsedNodes` |
| `{slug}.use_card_rendering` | `asset.useCardRendering` |
| `map_config` | `map` |
| `map_api_keys` | `map.apiKeys` |
| `map_icons` | `map.icons` |
| `search_config.usecustominput` | `search.useCustomInput` |
| `ros_madair.wasm_module`, `index_base_url`, `rdf_base_uri` | `relations.wasmModule`, `indexBaseUrl`, `rdfBaseUri` |
| `is_production` | `isProduction` |

The partials no longer pass `params` to `js.Build`. Themes that override partials can drop `params` from their own `js.Build` calls. The home page carousel (`index.ts`) still reads `@params` until the QLD theme includes the config block.

## Site Parameters (`config/_default/params.yaml`)

Site-specific parameters loaded by Hugo. This file is typically auto-generated from blob storage by `fetch-content.ts` and is **gitignored**. It contains site-specific text, branding, and configuration that varies per deployment.

## Environment Variables

Create a `.env` file in the project root:

| Variable | Required | Description |
|----------|----------|-------------|
| `BLOB_BASE_URL` | Yes (for blob fetch) | Azure Blob Storage base URL for fetching content and prebuild data |
| `SKIP_BLOB_FETCH` | No | Set to `true` to skip blob storage downloads (use local data only) |
| `DATA_FILE` | No | Specifies which business data JSON file to process (default: `test_data.json` in Docker) |
| `PAGEFIND_BINARY_PATH` | No | Path to the Pagefind binary (default: `./pagefind-bin`) |
| `VITE_DEBUG` | No | Set to `true` for debug logging in the frontend (auto-set in `.env.development`) |
| `STARCHES_INCLUDE_PRIVATE` | No | Set to `1` to include private/non-public resources |
| `HUGO_MODULE_WORKSPACE` | No | Path to Hugo workspace file for parallel development (set by `npm run dev`) |

## Prebuild Configuration (`prebuild.json`)

Controls the ETL data pipeline. Located in `prebuild/prebuild.json`.

```json
{
    "graphs": {
        "*": {
            "text": { "characters": 2000, "warnOnly": true }
        },
        "HeritageItem": {
            "fields": {
                "geometry": "geospatial_coordinates",
                "Category": "monument_type, all, then ancestors.0",
                "images": "images",
                "names": "monument_name, all",
                "excerpt": "description, where description_type is Summary"
            },
            "geometry": "geometry",
            "filters": ["Category"],
            "thumbnail": { "field": "images" },
            "text": { "index": ["names"], "characters": 2000, "warnOnly": true },
            "card": ["excerpt"]
        }
    },
    "indexes": { "map": { "join": "pagefind", "category": "Category" } },
    "customDatatypes": {
        "tm65centrepoint": "non-localized-string"
    },
    "sources": [
        {
            "resources": "prebuild/business_data/registries.json",
            "public": true,
            "searchFor": ["3a6ce8b9-0357-4a72-b9a9-d8fdced04360"],
            "slugPrefix": "REG_"
        }
    ]
}
```

### Field Reference

| Field | Description |
|-------|-------------|
| `graphs` | Per graph: its fields, search text, card, filters, geometry, thumbnail and file URLs (see [Define how a model is searched](howto-define-search.md)) |
| `indexes` | Settings for each index: `indexes.map.join` and `indexes.map.category` (see [Data Pipeline](data-pipeline.md)) |
| `customDatatypes` | Override Arches datatype handling for specific types |
| `sources` | Data source definitions (see below) |

The file is checked against `packages/contracts/schemas/prebuild.schema.json` when the builder starts.

### Sources

Each entry in the `sources` array defines a data file to process:

| Field | Description |
|-------|-------------|
| `resources` | Path to the Arches JSON export file (supports regex patterns like `buildings_.*.json`) |
| `public` | Whether the resources are publicly accessible |
| `slugPrefix` | Prefix added to generated URL slugs (e.g. `REG_`, `AAI_`) |
| `searchFor` | Array of specific resource model UUIDs to process from this file |
| `dependencies` | Array of additional data files needed for related resources |

## Template Precompilation (`starches.templates.json`)

Controls which Handlebars templates are precompiled for the frontend. Located in the project root.

```json
{
  "templateSources": [
    {
      "module": "github.com/flaxandteal/hugo-theme-qld-design-system",
      "dir": "static/templates",
      "htmlTemplates": [
        "result-card-template.html",
        "filter-list-template.html",
        "asset-nodegroup-template.html",
        "map-dialog-template.html"
      ]
    },
    {
      "dir": "static/templates",
      "mdTemplates": [
        "heritage-asset-public-hb.md",
        "activity.md"
      ]
    }
  ],
  "cdnBase": "https://cdn.jsdelivr.net/npm/@qld-gov-au/qgds-bootstrap5@2.0.9/dist/...",
  "components": [
    {
      "name": "header",
      "partials": ["headerBrand"]
    }
  ],
  "outputDir": "static/js",
  "outputFile": "precompiled-templates.js"
}
```

### Field Reference

| Field | Description |
|-------|-------------|
| `templateSources[].module` | Hugo module path that contains the templates (for module-installed themes) |
| `templateSources[].dir` | Directory within the module (or project) containing the templates |
| `templateSources[].localpath` | Alternative to `module` — local filesystem path for the theme |
| `templateSources[].htmlTemplates` | List of HTML Handlebars templates to precompile |
| `templateSources[].mdTemplates` | List of Markdown Handlebars templates to precompile |
| `cdnBase` | CDN URL for components that need to be fetched and compiled |
| `components` | CDN components and their partials to include |
| `outputDir` | Output directory for compiled templates (keep as `static/js`) |
| `outputFile` | Output filename (keep as `precompiled-templates.js`) |

## Content Front Matter

Hugo content pages use YAML front matter to configure each page. See [Templates](templates.md) for the full front matter reference for map and asset pages.
