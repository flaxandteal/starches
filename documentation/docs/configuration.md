# Configuration Reference

A {{ product }} site keeps its {{ product }} config in the folder `{{ product_slug }}/config/`, one short file per section. A small site can keep it all in one `site.yaml` at the site root instead. Both hold the same keys, and both are checked against one schema, described key by key in [Config schema](reference-config-schema.md).

## Which file a setting goes in

| File | Holds | The test |
|---|---|---|
| Content front matter | The page's words, pictures and routing: `title`, `hero`, `includeSearch`, `layout`, and the name of a preset (`map: wide-view`) | Would an editor change it when rewriting that page? |
| `{{ product_slug }}/config/` (or `site.yaml`) | How the site works, grouped by feature: the map (with its presets and its indexer), search, the record page, relations, the theme (with its tokens), components, and the build settings (models, graphs, sources, the site's own indexers, permissions, the page template folder) | Does it change how the site works? |
| `hugo.yaml` | Hugo's own settings only: `baseURL`, `publishDir`, module imports and mounts, markup, security, and a Hugo theme's own params | Is it Hugo's, or a Hugo theme's? |

A page that needs its own map view names a preset in its front matter (`map: wide-view`) rather than carrying `center` and `zoom` itself.

## The config folder

```
{{ product_slug }}/
  config/
    map.yaml             map: minSearchZoom, basemaps, overlays, features, maxMapPoints, presets, index, …
    search.yaml          search: minSearchLength, allowSearchContext, filterLabels, index, …
    asset.yaml           asset: …
    theme.yaml           theme: name, tokens
    components.yaml      components: "*"
    permissions.yaml     permissions: …
    prebuild.yaml        sources, referenceSources, models, customDatatypes
    indexes.yaml         indexes: …   (only for the site's own indexers)
    graphs.yaml          graphs: "*": …   (only for the default entry)
    graphs/
      <name>.yaml        one graph's entry, beside pages/<slug>.md
  pages/
  components/
```

- **One file, one key.** `<key>.yaml` holds the top-level key it is named after, written as it would be in `site.yaml`, so `map.yaml` starts with `map:`. Moving a section out of `site.yaml` is cut and paste.
- **A feature's file holds all its settings,** whether they reach the page or not. `map.yaml` holds the map's runtime settings, its presets (`map.presets`) and its indexer's options (`map.index`); `search.yaml` holds the Pagefind indexer's (`search.index`) and the card store's (`search.cards`); `theme.yaml` holds the design tokens (`theme.tokens`). The page never gets those five: the loader strips them before it writes the page's config.
- **`prebuild.yaml` holds several keys:** any keys that never reach a page and have no file of their own. That is `sources`, `referenceSources`, `models` and `customDatatypes`, and the build switches `allowMissingIds`, `maxGeometryStringLength`, `permissionsFile` and `pages` if a site sets them. A key that reaches the page is an error there.
- **`graphs/<name>.yaml` holds one graph's entry**, without a `graphs:` line, named as the graph is in `models`. The `"*"` default entry goes in `graphs.yaml`.
- **A key set in two files is a build error** naming both, and so is a site with both `site.yaml` and the folder.
- Only `.yaml` files are read. A file holding only comments sets nothing; `init` writes `search.yaml` and `theme.yaml` that way, as examples.

For example:

```yaml
# {{ product_slug }}/config/map.yaml
map:
  minSearchZoom: 4.75
  presets:
    home: { center: [144, -22.5], zoom: 4.5 }
  index:
    category: Category
```

```yaml
# {{ product_slug }}/config/search.yaml
search:
  minSearchLength: 3
  filterLabels: { Category: Type }
```

```yaml
# {{ product_slug }}/config/theme.yaml
theme:
  name: default
  tokens:
    color:
      text:
        link: { $type: color, $value: "#aa0000" }
```

```yaml
# {{ product_slug }}/config/graphs/HeritagePlace.yaml
fields:
  geometry: geospatial_coordinates
  names: monument_name, all
geometry: geometry
```

```yaml
# {{ product_slug }}/config/prebuild.yaml
models:
  076f9381-7b00-11e9-8d6b-80000b44d1d9: { name: Heritage Place }
sources:
  - resources: prebuild/business_data/registries.json
    slugPrefix: REG_
```

`init` writes the folder, filled in from `prebuild/`.

## One `site.yaml`

A small site can keep every key in one `site.yaml` at the site root. This is the whole config of a site in one file; split into the folder, each top-level key is its own file:

```yaml
# Runtime settings reach the page, in its config block; map.presets, map.index,
# search.index, search.cards and theme.tokens never do.
search:
  minSearchLength: 3
  allowSearchContext: true
  filterLabels: { Category: Type }
map:
  minSearchZoom: 4.75
  maxMapPoints: 100000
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
  # Named map views a page picks in its front matter: map: wide-view.
  presets:
    wide-view:
      center: [144, -22.5]   # [longitude, latitude]
      zoom: 4.5
      mobileZoom: 3
      basemaps:
        - id: vector
          label: Map
          config: { type: arcgis-vector, url: "https://example.org/VectorTileServer", attribution: "© Example" }
  # The map indexer: join defaults to pagefind while Pagefind runs.
  index: { category: Category }
asset:
  defaultShowFull: false
  collapsedNodes: [history-asset-overview]

# The page chrome. Each key is optional: Hugo falls back to its title, menus.main and
# menus.footer, and the footer then to the accessibility page.
site:
  name: Ravensfold Heritage Records
  logo: { src: /img/logo.svg, alt: Ravensfold Heritage Records }
  nav:
    - { label: Search the map, url: / }
    - { label: About, url: /about/ }
  footer:
    - { label: Accessibility, url: /accessibility/ }

# Look: the default theme, adjusted by the site's design token overrides.
theme:
  name: default
  tokens:
    color:
      text:
        link: { $type: color, $value: "#aa0000" }

# Every {{ product }} component is included; list names instead to ship only those.
components: "*"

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

The page config block (`<script type="application/json" id="{{ product_slug }}-config">`) carries only the runtime keys: the keys of the runtime config schema. `models`, `graphs`, `sources`, `indexes`, `permissions` and `pages` never reach a page, and nor do the build keys under a runtime key: `map.presets`, `map.index`, `search.index`, `search.cards` and `theme.tokens`. So permissions can sit in the site config safely. To keep them out of the site repository anyway, point `permissionsFile` at another file.

The builder, the CLI, the plain adapter and the theme build read the site config from Node through one loader (`readSiteFile` in `packages/contracts/src/site-file.ts`). Hugo reads `site.yaml` as `site.Data.site` and the folder as `site.Data.siteconfig`, through mounts the CLI's `init` adds to a YAML Hugo config (and prints for any other). A site has only one of the two, and Hugo skips the mount whose source is missing:

```yaml
module:
  mounts:
    - source: site.yaml
      target: data/site.yaml
    - source: {{ product_slug }}/config
      target: data/siteconfig
```

The partial `site-data.html` flattens the folder into the shape `site.yaml` has, so the other partials read either one the same way.

### Map features and options

Map features are switched on under `map.features`, keyed by name. Without the key, `draw` (polygon selection), `basemapSwitcher` and `overlayToggles` are on. `geolocate` (the locate-me button, with an optional `maxZoom`), `layerOnZoom` (a flat asset layer when zoomed out) and `cluster` are off unless listed. `cluster` groups nearby markers into a circle showing their count, and clicking one zooms to where it splits; `radius` (pixels, default 50) and `maxZoom` (default 14) tune it. Boundaries are never grouped. Setting the key replaces the list, so name every feature you want; `features: {}` turns all off. A bookmarked `selectionPolygon` still filters results with drawing off. The code stays in the map bundle either way.

`map.options` is passed to MapLibre's `Map` ([MapOptions](https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/MapOptions/)) over {{ product }}'s defaults, so a site can set `maxZoom`, `minZoom`, `maxBounds`, `dragRotate`, `scrollZoom`, `attributionControl`, `fadeDuration` (0 unless set), `renderWorldCopies` and the other MapLibre map options that can be written as config. The page sets `container`, `style` (from `map.basemaps`), `center`, `zoom`, `bearing`, `pitch` (from `map.pitch`) and `bounds` itself; the map ignores those with a warning naming where each comes from. `map.plugins` adds the site's own map features: see [Add a MapLibre plugin to your site](howto-add-a-basemap-or-overlay.md#add-a-maplibre-plugin-to-your-site).

Every result the spatial index can place is drawn and listed. `map.maxMapPoints` (default 300) limits only the results the index cannot place, each of which costs a fragment fetch.

While the map is dragged or zoomed, markers and the result list update at most every `map.moveSearchMs` milliseconds (default 150), and once more when the move ends, including any glide after the release.

### Presets

A map preset, under `map.presets`, sets `center`, `zoom`, `mobileZoom` and `basemaps` for the pages that name it. In front matter:

```yaml
---
title: Search
includeSearch: true
map: wide-view
---
```

The preset's centre and zoom go on the map element, and its basemaps replace `map.basemaps` for that page. A name the site config does not have is a build warning, and the page keeps its own front matter.

### Sources

Each entry in `sources` names a data file to process:

| Field | Description |
|-------|-------------|
| `resources` | Path to the Arches JSON export file (supports regex patterns like `buildings_.*.json`) |
| `public` | Whether the resources are publicly accessible |
| `slugPrefix` | Prefix added to generated URL slugs (e.g. `REG_`, `AAI_`) |
| `searchFor` | Array of specific resource model UUIDs to process from this file |
| `dependencies` | Array of additional data files needed for related resources |

`referenceSources` lists data files (regex patterns starting `prebuild/business_data/`) whose records other records link to. The build loads them first, so each record's `__cache` carries the name and descriptors of the records it links to, and its page can show them without fetching each one. A linked record's name and descriptors are copied into the linking record whatever the linked record's own permission: a public "Signed off by" node shows the person's name even when that person's record is private and not published. The node's own permission decides whether it shows. Without `referenceSources` or `dependencies`, a link to a record in another file is not cached, and the page shows it as unknown.

## Checking values

`site.yaml`, and each file of the folder, is checked against `packages/contracts/schemas/site.schema.json` whenever Node reads it: an unknown key or a bad value stops the build with the file and its key path. In the browser only key names are checked: an unknown key is logged as `config: <path>: unknown key` in development and never stops the page. To check the values of a legacy Hugo site, run `node scripts/validate-site-config.mjs <file>` on the merged config as JSON (for example from `hugo config --format json`); it prints each problem with its key path and exits 1 on errors.

A theme that overrides a page partial must include the config partial, `{{ '{{ partial (printf "%s/config.html" site.Data.brand.slug) . }}' }}`, so the page still gets its block. A theme that reads config itself reads the runtime keys of the site config from `{{ '{{ partialCached (printf "%s/site-config.html" site.Data.brand.slug) "site-config" }}' }}`.

## The old locations

Every older location from before the site config still works, and warns once per build naming the key and where it goes. The site config (`site.yaml` or the folder) wins over all of them. The earlier layout of the site config itself (`search.minSearchZoom`, top-level `presets` and `tokens`, `indexes.map`, `indexes.pagefind`, `indexes.cards` and `data.yaml`) is not read: the build stops on each, naming the key, and `MIGRATION-NOTES.md` says where it went. `components: []` now ships no default components; `"*"` ships them all.

| Old location | Read by | Moves to |
|---|---|---|
| Top-level `minSearchLength`, `allowSearchContext` in `site.yaml` or Hugo params | Node loader, the page | `search.minSearchLength`, `search.allowSearchContext` |
| Top-level `minSearchZoom`, `maxMapPoints` in `site.yaml` or Hugo params | Node loader, the page | `map.minSearchZoom`, `map.maxMapPoints` |
| `prebuild/prebuild.json` | builder, CLI | the same keys in the site config |
| `prebuild/graphs.json` | builder | `models` |
| `prebuild/permissions.json` | builder | `permissions` (or `permissionsFile`) |
| `{{ product_slug }}/site.json` | plain adapter | the same keys |
| `{{ product_slug }}/theme/tokens.json` | theme build | `theme.tokens` |
| Hugo `params.{{ product_slug }}` and `params.{{ product_slug }}_config` | Hugo, CLI | the same keys (camelCase) |
| Hugo `params.map_config`, `map_api_keys`, `map_icons`, `search_config`, `node_config`/`nodeConfig`, `default_show_full_asset`, `ros_madair`, `carousel` | Hugo | see [Legacy keys](reference-config-schema.md#legacy-keys) |
| Front matter `center`, `zoom`, `mobileZoom` | Hugo | a preset under `map.presets`, named by `map: <name>` |
| Front matter `map_config`, `search_config`, `{{ product_slug }}`, `{{ product_slug }}_config` | Hugo | `site.yaml`, or a map preset for one page's map |

In the page config block the order, lowest to highest, is: the legacy Hugo params, then `params.{{ product_slug }}`, then the page's front-matter block, then the site config, then the page's map preset. Nested maps merge key by key. The Hugo adapter (`adapters/hugo/config`) maps legacy names onto canonical ones in the browser, restores the camelCase of keys Hugo lowercases, and turns the strings `"true"` and `"false"` into booleans. Pages built before the block existed, which carry config in a `data-config` attribute or a window global, still load but log a deprecation warning in development. `MIGRATION-NOTES.md` says how to move a site.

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
    - source: {{ product_slug }}/config
      target: data/siteconfig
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
- **`module.mounts`** — Mount points map source files into Hugo's virtual filesystem. The config folder must be mounted to `data/siteconfig` (or `site.yaml` to `data/site.yaml`), and the alizarin WASM binary to `static/wasm/`. Mounting any file into `data` replaces Hugo's default `data` mount, so add `- source: data`, `target: data` too if the site has a `data/` folder.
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

The builder installs Pagefind from the fork's `v1.5.2-catalogue.1` release, which has Linux, Windows and FreeBSD binaries but none for macOS yet. On a Mac the install fails until the release's build is re-run; until then, build the index on Linux.

## Content Front Matter

Hugo content pages use YAML front matter for the page's words, pictures and routing. See [Templates](templates.md) for the front matter of map and asset pages.
