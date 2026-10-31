# Configuration Reference

A {{ product }} site keeps all of its {{ product }} config in one file, `site.yaml`, at the site root. It is checked against one schema, described key by key in [Config schema](reference-config-schema.md).

## Which file a setting goes in

| File | Holds | The test |
|---|---|---|
| Content front matter | The page's words, pictures and routing: `title`, `hero`, `includeSearch`, `layout`, and the name of a preset (`map: wide-view`) | Would an editor change it when rewriting that page? |
| `site.yaml` | How the site works: runtime settings (map, search, asset, relations), theme and tokens, components, build settings (models, graphs, sources, indexes, permissions, the page template folder) and named presets | Does it change how the site works? |
| `hugo.yaml` | Hugo's own settings only: `baseURL`, `publishDir`, module imports and mounts, markup, security, and a Hugo theme's own params | Is it Hugo's, or a Hugo theme's? |

A page that needs its own map view names a preset in its front matter (`map: wide-view`) rather than carrying `center` and `zoom` itself.

## `site.yaml`

```yaml
# Runtime settings: these reach the page, in its config block.
minSearchZoom: 4.75
minSearchLength: 3
maxMapPoints: 100000
allowSearchContext: true
map:
  # Which map features are on (see below); features: {} turns them all off.
  features: { draw: {}, basemapSwitcher: {}, overlayToggles: {}, geolocate: {} }
  defaultBasemap: vector
  overlays:
    - id: cadastre
      label: Cadastral Parcels
      visible: false
      config:
        type: wms-export
        tiles: "https://example.org/export?bbox={bbox-epsg-3857}&f=image"
  # Template partial for the search column, and the bottom-sheet popup on narrow screens.
  searchPartial: search-map.html
  bottomSheet: true
  # MapLibre Map options over the defaults.
  options: { maxZoom: 18, dragRotate: false }
asset:
  defaultShowFull: false
  collapsedNodes: [history-asset-overview]
search:
  filterLabels: { Category: Type }

# Look: a built-in theme, adjusted by design token overrides.
theme:
  name: public-sector
tokens: {}

# Components to ship; an empty list ships them all.
components: []

# Named settings a page picks in its front matter: map: wide-view.
presets:
  map:
    wide-view:
      center: [144, -22.5]   # [longitude, latitude]
      zoom: 4.5
      mobileZoom: 3
      basemaps:
        - id: vector
          label: Map
          config: { type: arcgis-vector, url: "https://example.org/VectorTileServer", attribution: "© Example" }

# Build settings: read by the builder only, and never written into a page.
models:                      # graph id to its file in prebuild/graphs/resource_models/
  076f9381-7b00-11e9-8d6b-80000b44d1d9: { name: Heritage Place }
graphs:                      # how each graph is indexed (see "Define how a model is searched")
  "*":
    text: { characters: 2000, warnOnly: true }
  HeritagePlace:
    fields:
      geometry: geospatial_coordinates
      Category: monument_type, all, then ancestors.0
      names: monument_name, all
    geometry: geometry
    filters: [Category]
    search: pages/heritage_place.search.md
indexes:
  map: { join: pagefind, category: Category }
customDatatypes:
  tm65centrepoint: non-localized-string
sources:
  - resources: prebuild/business_data/registries.json
    public: true
    searchFor: [3a6ce8b9-0357-4a72-b9a9-d8fdced04360]
    slugPrefix: REG_
permissions:                 # or permissionsFile: a path, to keep them out of this file
  HeritagePlace:
    "": true
    geometry: true
    spatial_record_compilation: false
pages: {{ product_slug }}/pages     # folder of page templates; this is the default
```

The page config block (`<script type="application/json" id="{{ product_slug }}-config">`) carries only the runtime keys: the top-level keys of the runtime config schema. `models`, `graphs`, `sources`, `indexes`, `permissions`, `tokens`, `pages` and `presets` never reach a page, so permissions can sit in `site.yaml` safely. To keep them out of the site repository anyway, point `permissionsFile` at another file.

The builder, the CLI, the plain adapter and the theme build read `site.yaml` from Node through one loader (`readSiteFile` in `packages/contracts/src/site-file.ts`). Hugo reads it as `site.Data.site`, through a mount the CLI's `init` adds to a YAML Hugo config (and prints for any other):

```yaml
module:
  mounts:
    - source: site.yaml
      target: data/site.yaml
```

### Map features and options

Map features are switched on under `map.features`, keyed by name. Without the key, `draw` (polygon selection), `basemapSwitcher` and `overlayToggles` are on. `geolocate` (the locate-me button, with an optional `maxZoom`) and `layerOnZoom` (a flat asset layer when zoomed out) are off unless listed. Setting the key replaces the list, so name every feature you want; `features: {}` turns all off. A bookmarked `selectionPolygon` still filters results with drawing off. The code stays in the map bundle either way.

`map.options` is passed to MapLibre's `Map` over {{ product }}'s defaults, so a site can set `maxZoom`, `minZoom`, `maxBounds`, `dragRotate`, `scrollZoom`, `attributionControl`, `fadeDuration` (0 unless set), `renderWorldCopies` and the other MapLibre map options that can be written as config. The page sets `container`, `style` (from `map.basemaps`), `center`, `zoom`, `bearing`, `pitch` (from `map.pitch`) and `bounds` itself; the map ignores those with a warning naming where each comes from. `map.plugins` adds the site's own map features: see [Add a MapLibre plugin to your site](howto-add-a-basemap-or-overlay.md#add-a-maplibre-plugin-to-your-site).

Every result the spatial index can place is drawn and listed. `maxMapPoints` (default 300) limits only the results the index cannot place, each of which costs a fragment fetch.

While the map is dragged or zoomed, markers and the result list update at most every `map.moveSearchMs` milliseconds (default 150), and once more when the move ends, including any glide after the release.

### Presets

A map preset sets `center`, `zoom`, `mobileZoom` and `basemaps` for the pages that name it. In front matter:

```yaml
---
title: Search
includeSearch: true
map: wide-view
---
```

The preset's centre and zoom go on the map element, and its basemaps replace `map.basemaps` for that page. A name `site.yaml` does not have is a build warning, and the page keeps its own front matter.

### Sources

Each entry in `sources` names a data file to process:

| Field | Description |
|-------|-------------|
| `resources` | Path to the Arches JSON export file (supports regex patterns like `buildings_.*.json`) |
| `public` | Whether the resources are publicly accessible |
| `slugPrefix` | Prefix added to generated URL slugs (e.g. `REG_`, `AAI_`) |
| `searchFor` | Array of specific resource model UUIDs to process from this file |
| `dependencies` | Array of additional data files needed for related resources |

## Checking values

`site.yaml` is checked against `packages/contracts/schemas/site.schema.json` whenever Node reads it: an unknown key or a bad value stops the build with its key path. In the browser only key names are checked: an unknown key is logged as `config: <path>: unknown key` in development and never stops the page. To check the values of a legacy Hugo site, run `node scripts/validate-site-config.mjs <file>` on the merged config as JSON (for example from `hugo config --format json`); it prints each problem with its key path and exits 1 on errors.

A theme that overrides a page partial must include the config partial, `{{ '{{ partial (printf "%s/config.html" site.Data.brand.slug) . }}' }}`, so the page still gets its block. A theme that reads config itself reads the runtime keys of `site.yaml` from `{{ '{{ partialCached (printf "%s/site-config.html" site.Data.brand.slug) "site-config" }}' }}`.

## The old locations

Every older location still works, and warns once per build naming the key and where it goes in `site.yaml`. `site.yaml` wins over all of them.

| Old location | Read by | Moves to |
|---|---|---|
| `prebuild/prebuild.json` | builder, CLI | the same keys in `site.yaml` |
| `prebuild/graphs.json` | builder | `models` |
| `prebuild/permissions.json` | builder | `permissions` (or `permissionsFile`) |
| `{{ product_slug }}/site.json` | plain adapter | the same keys |
| `{{ product_slug }}/theme/tokens.json` | theme build | `tokens` |
| Hugo `params.{{ product_slug }}` and `params.{{ product_slug }}_config` | Hugo, CLI | the same keys (camelCase) |
| Hugo `params.map_config`, `map_api_keys`, `map_icons`, `search_config`, `node_config`/`nodeConfig`, `default_show_full_asset`, `ros_madair`, `carousel` | Hugo | see [Legacy keys](reference-config-schema.md#legacy-keys) |
| Front matter `center`, `zoom`, `mobileZoom` | Hugo | a preset under `presets.map`, named by `map: <name>` |
| Front matter `map_config`, `search_config`, `{{ product_slug }}`, `{{ product_slug }}_config` | Hugo | `site.yaml`, or a map preset for one page's map |

In the page config block the order, lowest to highest, is: the legacy Hugo params, then `params.{{ product_slug }}`, then the page's front-matter block, then `site.yaml`, then the page's map preset. Nested maps merge key by key. The Hugo adapter (`adapters/hugo/config`) maps legacy names onto canonical ones in the browser, restores the camelCase of keys Hugo lowercases, and turns the strings `"true"` and `"false"` into booleans. Pages built before the block existed, which carry config in a `data-config` attribute or a window global, still load but log a deprecation warning in development. `MIGRATION-NOTES.md` says how to move a site.

## Hugo configuration (`hugo.yaml`)

Hugo's own settings, and the params of a Hugo theme such as the QLD design system's header and footer. For example:

```yaml
baseURL: '/'
languageCode: 'en-gb'
title: 'Heritage Register'
publishDir: "docs"

markup:
  goldmark:
    renderer:
      unsafe: true            # Allow raw HTML in markdown

module:
  imports:
    - path: 'github.com/flaxandteal/hugo-theme-qld-design-system'
    - path: 'github.com/flaxandteal/starches/v3'
  mounts:
    - source: static
      target: static
    - source: site.yaml
      target: data/site.yaml
    - source: node_modules/alizarin/dist/alizarin_bg.wasm
      target: static/wasm/alizarin_bg.wasm

security:
  funcs:
    getenv:
      - '^BLOB_'
      - '^HUGO_'
```

- **`publishDir`** — Output directory for the built site. Set to `docs` by default.
- **`module.imports`** — Hugo modules to import: your theme and the {{ product }} module.
- **`module.mounts`** — Mount points map source files into Hugo's virtual filesystem. `site.yaml` must be mounted to `data/site.yaml`, and the alizarin WASM binary to `static/wasm/`. Mounting any file into `data` replaces Hugo's default `data` mount, so add `- source: data`, `target: data` too if the site has a `data/` folder.
- **`security.funcs.getenv`** — Allowlisted environment variable prefixes that Hugo templates can read.

A site-wide analytics token such as `params.ga4token` stays a Hugo param: the theme's head template reads it, and it does not change how {{ product }} works.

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

## Content Front Matter

Hugo content pages use YAML front matter for the page's words, pictures and routing. See [Templates](templates.md) for the front matter of map and asset pages.
