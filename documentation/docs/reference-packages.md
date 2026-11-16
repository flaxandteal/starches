# Packages

Each folder under `packages/` and `adapters/` is an npm workspace package named `@<scope>/<folder>`, where `<scope>` is the brand's `npmScope` (the adapters are `@<scope>/hugo-adapter` and `@<scope>/plain-adapter`). npm links them into `node_modules`, and every tool resolves them from there. Their tests run in the root Vitest projects.

## Doors

A package's `package.json` `exports` lists its doors: the only paths another package, `assets/` or a site may import. Anything else fails to resolve (`scripts/verify.test.mjs` checks). Inside a package, import by relative path.

| Package | Doors | Why more than one |
|---|---|---|
| `contracts` | `.`, `/runtime`, `/node` | `/runtime` loads nothing generated, for core and the browser; `/node` needs Node, ajv and flatgeobuf |
| `core` | `.`, `/alizarin`, `/page`, `/csp-actions` | the records runtime, only for pages with detail records; `/page` is the page start-up (it needs the DOM); `/csp-actions` is a classic script |
| `pagefind` | `.`, `/indexer`, `/page`, `/search-ui`, `/store`, `/wasm-fallback` | the indexer runs in Node; `/page` is the search URL state every page with results reads; `/search-ui` loads Pagefind and joins the page's markup to the store, kept out of `/page` so the asset page never loads it; `/store` is the search store the components read; `/wasm-fallback` is a classic script |
| `search` | `/map-page`, `/search` | the map page entry, and the search manager the asset-list page also loads |
| `record` | `/record-page`, `/asset-list-page`, `/graph-page`, `/relations-entry` | the entries of the record, asset list and graph pages, which all read records with Alizarin; `/relations-entry` provides the Rós Madair relations, and the build adds it to the record and graph pages when the config has `relations` |
| `map` | `.`, `/indexer`, `/map-element`, `/map-features`, `/record-map`, `/draw`, `/arcgis`, `/markers`, `/marker-image` | the indexer runs in Node; the rest are below |
| `templates` | `.`, `/runtime` | the runtime runs in the browser, with no parser |
| `components` | `.`, one per element (`/result-card`, ...), `/page-components` | below |
| `tokens`, `ui-build`, `ros-madair` | `.` | |
| `builder` | `.` (its bin), `/indexer` | what the map and Pagefind indexers use from the builder that runs them, sharing its registry state |
| `cli` | `.` | the `Adapter` type and init helpers the adapters implement against |
| `hugo-adapter` | `.`, `/config` | `/config` is the Hugo config normaliser, bundled into the browser config runtime |
| `plain-adapter` | `.` | |

- **Each element has a door.** An element's module registers its tag when it is imported, and a page bundles only the elements its template places (`componentModules` in `ui-build`). Behind a shared door every page would ship every element. The `components` barrel holds the helpers (`bind`, `define`, the contexts, `structure`, `reducedMotion`) and exports the element classes as types only. `/map-element` and `/map-features` are the map's elements, and `/record-map` is the record page's map.
- **Add-ons that import a site-provided library** (`/draw`, `/arcgis`) stay out of the map barrel, so a page without them never resolves the library.
- **`/markers` and `/marker-image` keep MapLibre out of pages that draw no map.** The map barrel reaches MapLibre (through the popup), and in the page build's code splitting a page that imports it shares a chunk with MapLibre. The search code builds markers through `/markers`. The record page imports nothing from the map package; the build adds `/record-map` to it only when a page template turns the map on.
- A package's `sideEffects` lists the modules that register elements, so a bundler drops the parts of a barrel a page does not use.

## How imports resolve

Each door in `exports` has three conditions: `source` (the TypeScript under `src/`), then `types` and `default` (the built `dist/`). Workspace tools ask for `source`, so nothing is built first; anything else, such as a site that installed a published package, gets `dist/`. npm ignores `exports` inside `publishConfig`, so a condition does that job.

The `source` condition is the one resolution setting, in each tool that needs it:
- TypeScript: `customConditions` in the root and builder `tsconfig.json`;
- esbuild: `conditions` in `scripts/verify.mjs` (`SOURCE`), `scripts/build-cli.mjs`, `ui-build`, the builder's `tsup.config.ts`, the tokens and config-runtime bundlers and `scripts/validate-site-config.mjs`;
- Vitest: `resolve.conditions` and `ssr.resolve.conditions` in `vitest.config.ts` (Vite replaces its defaults when given a list, so both are spelled out);
- Jest (the builder): `testEnvironmentOptions.customExportConditions`.

Hugo resolves the browser packages through its mounts (`assets/@<scope>/<folder>`), which ignore `exports`.

Code that runs in Node from a bundle (the CLI, and `ui-build` in `verify`) bundles the workspace packages and leaves every other package external (`bundleWorkspace()` in `scripts/verify.mjs`).

## Dependencies

A package declares every package its source imports: `dependencies` for what it needs at run time; `peerDependencies` for what the site installs (MapLibre, Alizarin, Swiper, html-to-pdfmake, draw, ArcGIS) and the sibling a part needs only in one place, optional where a site may not need it; `devDependencies` for build tools and for the workspace packages the builder and the CLI bundle in. `scripts/check-package-boundaries.mjs`, run by `verify`, fails when a package imports a package its `package.json` does not declare, or imports outside itself by relative path. Tests are not checked: they run with the root's tooling.

The root `package.json` keeps the workspace tooling and the libraries `assets/` imports (`scripts/root-imports.test.mjs` checks), because the page code is still root code. Since the record page moved, `assets/` imports no library directly, so the root declares no runtime dependencies: Alizarin is the record package's, and MapLibre the map's peer.

To add a dependency: `npm install <name> -w packages/<folder>`.

## Publishing

Nothing is published yet. `npm run build:packages` (`scripts/build-packages.mjs`) builds each publishable package's doors to `dist/`: JavaScript, with the chunks they share, and `.d.ts`. The builder builds with tsup and the CLI with `npm run build:cli`. `npm pack --dry-run -w packages/<folder>` then lists what would be published: `package.json` and `dist/`, plus the schemas for `contracts` and the token files for `tokens`. Never run `npm publish`.

`ui-build` still bundles the page code from `assets/` beside the packages, so it works only from this repository until that code becomes a package.

## Adding a package

1. Make `packages/<folder>/` with `src/index.ts`.
2. Write its `package.json`: `name` `@<scope>/<folder>`, its siblings' version, `type: module`, the licence, `sideEffects` (`false` unless it registers elements), `exports` with a `source`, `types` and `default` entry per door, `files: ["dist"]`, and its dependencies.
3. Run `npm install`, so npm links it.
4. Add its tests to the root Vitest `packages` project in `vitest.config.ts`.

## Contracts

Types, JSON Schemas and validators that the builder and the frontend must agree on (contract C10). Sources, schemas, scripts and tests only. The brand lives in `src/brand.ts`, which the Hugo mounts and the name check read.

- `npm run gen:types` builds `src/generated/` (types, schemas, the compiled config validator) from `schemas/*.json`. They are not committed. `typecheck`, `build:cli` and the builder's `build` and `pretest` run it.
- `scripts/compose-config-schema.mjs` writes `schemas/config.schema.json` from the `packages/*/schemas/config.part.json` fragments (core first, then the other parts by folder name) and fails when two parts declare the same key. `gen-types.mjs` runs it first; contracts names no tool.
- The main entry (`src/index.ts`) has no runtime dependencies: types, schemas (manifest, Pagefind record, spatial outputs, config), the brand, `validateConfig`, the runtime interfaces and the builder interfaces. A bundle test checks it pulls in nothing from `node_modules`.
- `src/runtime.ts` holds the provider interfaces, event names, plus `CONTRACTS_VERSION` and `brand`. It uses `import type` for generated config types, so it loads nothing from `src/generated/`. Core imports `@<scope>/contracts/runtime`, not the barrel. See [runtime interfaces](reference-runtime-interfaces.md).
- `src/builder.ts` holds `Source`, `Stage`, `Indexer`, `BuildContext`, `SourceRecord` and `IndexEntry`: types only. See [builder interfaces](reference-builder-interfaces.md).
- `normaliseConfig(raw)` (`src/normalise-config.ts`) takes canonical config only: it drops nulls, applies the defaults and lists keys that are not in the schema, by exact name. It knows nothing of Hugo.
- `validateConfig(config)` returns `{config, errors, warnings}`. It takes canonical camelCase config (`schemas/config.schema.json`), applies the defaults, resolves basemap presets and reports each problem as `<key.path>: <message>`. `gen-types.mjs` compiles the schema to ajv standalone code, so it needs no runtime compiler and runs under a strict CSP. The reference page is generated by `npm run docs:config`. `scripts/validate-site-config.mjs` bundles it in memory for Node and runs the Hugo adapter's `normaliseHugoConfig` first.
- `src/node.ts` is the `/node` door: `validate-outputs.ts` (`validateManifest`, `validateOutputs(dir)`), the site file reader (`site-file.ts`) and the JSON file helpers the builder and the indexers share (`build-helpers.ts`: `safeJsonParse`, `safeJsonParseFile`, `safeJsonParseFileSync`, `sharedResult`). It needs ajv, `flatgeobuf` and Node. No page bundle may include it or ajv; `scripts/bundle-contents.test.mjs` checks.
- The main entry also exports the canonical config normaliser (`normaliseConfig`, `movedKeys` and its helpers) and the generated key tables (`configDefaults`, `configShape`), which the Hugo adapter's normaliser builds on.
- Its tests are in the root `packages` project; the type-level tests (`test/runtime.test.ts`, `test/builder.test.ts`) are compiled by `npm run typecheck`.

## Core

Core owns the base of the site config schema (`schemas/config.part.json`: the schema header and `isProduction`).

Headless core: no DOM, no rendering engines. It runs in Node and in the browser bundle. `npm run typecheck` checks it against the ES2022 library with no DOM types, so a stray `document` fails the build.

It imports only the contracts package's runtime subpath (never its barrel).

- Exports: `CORE_CONTRACTS_VERSION`, `slugify`.
- `createSiteInstance({ target })` returns the instance: `provide`/`get` for providers (first `provide` per name wins) and `on`/`emit` for typed events on `target`.
- Its subpath doors are `/alizarin` and the page doors below.

### The page doors

`/page` (`src/page/`) is the start-up every page bundle shares: the config block reader and `startConfig(normalise)`, the manifest (`loadManifest`, `outputUrl`, `definitionsClient`, ...), `getSiteInstance`/`getConfig`/`getNavigationContext` and the debug log. It needs the DOM, so it is type-checked with the DOM library, unlike the rest of core. `startConfig` takes the normaliser for the block the site's generator writes: core never imports a generator. `/csp-actions` is the `data-action` click handler, built as a classic script.

### The `alizarin` subpath

`createRecords(alizarin, { paths, customDatatypes })` sets up the Alizarin static client once and returns `{ init, load, graphManager }`.

- `load(slug, model?)` gives `{ asset, meta }`, where `meta` has the resource id, geometry, centre point and title.
- The caller passes the loader's exports (client, stores, `wasmReady`) and the data paths, so core never imports Alizarin and the WASM loader stays swappable.
- Alizarin is an optional peer dependency: a site without detail pages never installs it.

## Pagefind (`pagefind`)

The tool owns the `search` config key (`schemas/config.part.json`), which holds `minSearchLength` and `allowSearchContext`. The Hugo adapter's page normaliser also gives the page these, and `map.minSearchZoom` and `map.maxMapPoints`, at the top level, where the page code reads them.

The Pagefind tool's client: `createSearch` (the search decision) and `pagefind.ts` (the text search, the fragment loader and the `.txt` fetch fallback). Moved unchanged out of core. Core does not import it. The map-facing types `Viewport` and `PolygonFilter` live in `@<scope>/contracts/runtime`, so the map does not depend on this package.

The search page's Pagefind code is in `src/page/`. `/page` holds the search URL state, last-viewed and navigation context (`search-context.ts`) and the page's card store (`cards`). `/search-ui` holds `loadPagefind`, which imports the site's `pagefind.js` (Pagefind's core JS API), and `mountSearchUi`, which joins a site's own input, the clear button and the result list to the store; `filter-ui.ts` keeps the filter and help toggles. `/wasm-fallback` holds the `.txt` fetch fallback script; Pagefind 1.5 would search in a worker that this fallback cannot reach, so `loadPagefind` sets `noWorker`.

`/store` (`search-store.ts`) is the search store, on [nanostores](https://github.com/nanostores/nanostores): `searchStore` holds the term, filters, filter counts, results, total, loading flag and the selected and focused result, `resultIds` is computed from the results, and `runSearch` and `setFilter` are its actions. It is a door of its own because the components read it and must not load the page start-up. It runs without the DOM; components read it through `@nanostores/lit`, and plain code with `subscribe` or `listen`. It lives here, not in `search`, because nothing in it knows about the map: the map-aware steps (layers, markers, the cover, the URL) stay in `search`.

The Pagefind indexer (Node only) is the `/indexer` door (`src/indexer/`): `pagefind.ts` builds the index, `emitter.ts` is the `Indexer` the builder runs. It reaches the builder through `@<scope>/builder/indexer`. The client entry never imports it; a bundle test checks that no page bundle contains an `/indexer/` path.

## Search page (`search`)

The search/map page: the code that joins the map and Pagefind, so neither of those packages depends on the other. `map-page.ts` is the map page entry (`/map-page`); it loads `map-glue.ts` (the host, `selectionPolygon` and `polygonFilter` the map element reads) and `search.ts` (the `SearchManager`: Pagefind results to map markers, layers and the cover; `/search`, which the asset-list page loads too). `managers.ts` holds the map getters (`getMap`, `getMapManager`, `getFlatbushManager`, `getSearchManager`) that only this page uses. It depends on core, pagefind, map and components; a site gets it with the map (`init` adds it unless `map.index` is false).

## Record pages (`record`)

The record (asset) page, the asset list and the graph page. It depends on core, components, templates and Alizarin, and not on the map or Pagefind: a site without a map or search installs neither.

- `record-page.ts` (`/record-page`) is the entry: it starts the page on `DOMContentLoaded`.
- `store.ts` is the page store. `AssetManager` loads the record once with Alizarin, and the store hands it to the page furniture through the asset page's context (`setRecord`), with its images (`extractImageList`), its page plan and the plan's `map` switch. It is the only module that uses Alizarin (`alizarin-loader.ts`; `alizarin-loader-inline.ts` is the inline-WASM variant).
- `navigation.ts` has `NavigationController`, a reactive controller on the asset page: prev/next and the links back to the results. It runs only when the site instance has `searchContext`, which the build's `search-navigation` add-on provides from Pagefind when the site installs it. Without search the page has no prev/next and keeps the template's back links.
- `page-parts.ts` holds the parts too small to be components: the title and model line, the registry list, the demo warning, the legacy record and the dates. They render with Lit's `render()`, not hand-built DOM.
- `debug-view.ts` is the full view (`?full=true`): every node in the components' treegrid, with its "Show all nodes" and "Expand all nodes" buttons and the Raw dialog, which shows a row's tile data. `recordRows` turns the rendered record into treegrid rows; a row hook draws the value as markdown and the Raw button. It is development only, so the store loads it with `import()` and a public view never downloads it. Its geometry links open the map package's preview (`geojsonPreview` on the site instance) when the record map is bundled. A later debug package is where it belongs.
- `asset-list-page.ts` (`/asset-list-page`) lists a model's records. The build adds the search package's search manager to it when the site installs search; without it the page still builds.
- `graph-page.ts` (`/graph-page`) shows a model's node and card trees in the treegrid (`card-renderer.ts` builds the card tree), and with Rós Madair a search for the model's resources. It reads `relations` from the site instance's config.
- `asset-config.ts` and `asset-url.ts` read the URL's `slug` and `full`.

## Map (`map`)

The map owns the `map` config key (`maxMapPoints` included) and the basemap and overlay definitions (`schemas/config.part.json`).

The map logic the add-on carries, so core imports no flatbush, flatgeobuf or Turf. A search-only page bundle contains none of them (tested in `scripts/bundle-contents.test.mjs`).

The source is in feature folders. `index.ts` (the barrel) and `config.ts` stay at the top of `src/`: the config types, preset expansion and API-key substitution (`resolveMapConfig(raw, warn)`) are read by every folder. Tests sit beside their code, `<name>.test.ts` in node and `<name>.browser.test.ts` in Chromium.
- `element/`: the map element. `map-element.ts` (`/map-element`) is `<elementPrefix>-map`, and `map-controller.ts` its `MapController`, which creates the MapLibre map and registers the built-in basemaps, overlays and features (see the components reference). `host.ts` has `MapHost`, the one object `search/src/map-glue.ts` builds (and provides as `mapHost`, with the URL's saved bounds added) from the page's search links, fragment loader, manifest URLs, popup template and logging. The element and controller import Lit, so they are only in the bundles that place them, through their own doors, never in the barrel; `search/src/map-glue.ts` keeps only the page glue (the host, `selectionPolygon`, `polygonFilter`), and the ArcGIS loader and the draw feature, which need site-provided libraries, are add-ons of the map page bundle.
- `features/`: what config switches on. `feature.ts` has the `MapFeature` interface and `runFeatures`, which sets up each feature named in `map.features` that is registered on the `map-feature` point and returns one teardown. `registry.ts` has the registry and its three points (`basemap-loader`, `overlay-type`, `map-feature`), kept on the site instance. `draw.ts` (the `/draw` door, not the barrel, as it imports the site-provided library) is the polygon selection feature (`drawFeature`); it provides `mapDraw` on the site instance and reads the page's polygon through `selectionPolygon`, which `search/src/map-glue.ts` provides. The other features (also outside the barrel): `basemapSwitcher` and `overlayToggles` add `controls.ts`' controls from the `mapLoad` state the page provides, `geolocate` adds MapLibre's locate-me button, `layerOnZoom` provides `layerOnZoom` (the layer names and switch zoom) for the page and `LayerManager` to read, and `cluster` provides `cluster` (radius and max zoom), from which the page draws the asset points through `addClusterLayers`: a clustered `assets-clustered` source that copies the points written to `assets` (a clustered source drops polygons, so boundaries stay on `assets`). `reset-control.ts` is the toolbar and `addButton`, and `touch.ts` detects a touch screen for the toolbar and popups.
- `layers/`: what the map draws. `overlays.ts` has `loadOverlay` and the built-in overlay types; `layer-manager.ts` registers layers; `paint.ts` reads layer paint values from the `map.*` design tokens; `markers.ts` (`/markers`) has `buildMarkers`, which takes the search-link function and the error logger as arguments; `marker-image.ts` (`/marker-image`) adds the marker image; `icons.ts` and `icons-svg-bundle.ts` are the category icons (`npm run generate-icon-bundle` rewrites the bundle); `popup.ts` handles feature selection and popups; `motion.ts` pulses the selected marker.
- `basemaps/`: the basemap loaders: `raster.ts`, `style.ts`, `arcgis.ts` (the `/arcgis` door, the only file that imports `@esri/maplibre-arcgis`; the barrel never exports it), `arcgis-request.ts` (the `f=json` request rewrite) and `index.ts` (`registerBuiltInBasemaps`, `getBasemapLoader`).
- `search/`: the in-browser spatial query. `spatial.ts` loads and queries the index, `viewport.ts` and `polygon-filter.ts` narrow it to the view and the drawn polygon, `bbox.ts` bounds a geometry, and `flatbush-manager.ts` has `FlatbushManager`, built with the site instance and the host; the map controller creates and provides it as `flatbushManager`. The page code reaches `FlatbushManager` and the `MapPageHost` type through the barrel.
- `record/`: the record page's map. `record-map.ts` (`/record-map`) is `<elementPrefix>-record-map`. It reads the record from the asset page's context and shows only when the graph's page template sets `map: true` and the record has a location. `record-map-controller.ts` draws the record's shape and marker with `map.record` config (`style`, `zoom`, `pitch`) over the defaults. The module also provides `geojsonPreview` (`geojson-preview.ts`), the full view's geometry dialog.
- `list/`: `map-features.ts` (`/map-features`) is `<elementPrefix>-map-features`, the records in the map's view as links, for people who cannot use the map. Its name predates the feature folder; it is not a map feature. `map-features-controller.ts` keeps its ids in step with the map's `bounds`.
- `indexer/`: build time only, below.

The spatial indexer (Node only) is the `/indexer` door (`src/indexer/`): `locations.ts`, `flatbush.ts` and `spatial.ts` (the `Indexer`, which requires `pagefind`). `flatbush.ts` writes FlatGeobuf through the builder's `reindexFgb`, from `@<scope>/builder/indexer`.

```ts
import { loadSpatial, createViewport, clipToPolygon, createPolygonFilter } from '@<scope>/map';
```

- `loadSpatial` and `createSpatial` read the Flatbush index and FlatGeobuf features; `nearest` uses Turf.
- `createViewport` holds the area the search is limited to and emits `bounds`; `clipToPolygon` cuts a bbox to the selection polygon.
- `createPolygonFilter(cards)` keeps the results inside the selection polygon. The map bundle provides it on the site instance as `polygonFilter`, and `search/src/search.ts` reads it when a search runs; `createSearch` takes it as the optional `filterPolygon`. Without it a polygon is ignored and a warning is logged.

## Relations provider (`ros-madair`)

The provider owns the `relations` config key (`schemas/config.part.json`).

Optional relations provider: finds the resources linked to and from a resource, and lists a model's resources page by page, using the Ros Madair index. It runs on the v1 engine (`SparqlStore`); the engine is loaded with `import()` on first use and nothing in core imports this package. Only the `relations-entry` bundle imports it: the page templates include that bundle when `ros_madair` is set in the site params, and it provides the provider as `relations` on the site instance. The asset and graph-detail pages read `relations` from the instance only when their config enables relations, so with `ros_madair` unset nothing of this package is downloaded.

```ts
import { createRelations } from '@<scope>/ros-madair';

const relations = createRelations({ wasmModule, indexBaseUrl, rdfBaseUri });
const links = await relations.related(resourceId);
const search = await relations.modelResources(graphId);
const firstPage = await search.loadNext();
```

- `wasmModule`, `indexBaseUrl` and `rdfBaseUri` are the `relations` config keys.
- `onMetaDiscovered` is called with the names and slugs found while resolving links.
- `query` is not supported by the v1 engine and rejects.
- `related` returns full `Relation` records, not the bare ids of the `Relations` contract, until the contract is widened.
- The `window.sparqlStore` debug global that the page code set is deliberately removed: this package has no DOM.

## Components

Components own the `components`, `carousel` and `asset` config keys (`schemas/config.part.json`).

Web components for the search UI, and the plain-HTML binding they share. Their tests are `*.browser.test.ts`, beside the component or controller they test (`src/components/search/result-card/result-card.browser.test.ts`) or, for components not yet moved into folders and for page-template cases, in `test/`. `test/dom.ts` has `settle` (wait for every element down the shadow trees) and `deepText`. The root `browser` project runs them in Chromium.

- `bind(root, data)` fills plain HTML from data through `data-field`, `data-attr`, `data-each`, `data-if` and `data-markdown`. See [binding attributes](reference-binding-attributes.md).
- A site customises a component with one `<template data-<slug>="<name>">` in the page: its markup (bound with `data-field`) and an optional `<style>`. The card renders that instead of its default. The style is read once into a constructable stylesheet and adopted inside the card, so it is scoped to the card and passes a strict `style-src`.
- A template whose name has no component defines `<elementPrefix>-<name>` on load (`definePageComponents()`), rendering only that layout.
- `ResultCard` is plain Lit (`static styles`, `@property` accessors, `render()`). Its default markup exposes `part="card"`, `title`, `image` and `excerpt` for `::part()`, and reads the `--<cssPrefix>-card-gap` token.

The folder is mounted for Hugo at `assets/<npmScope>/components`, and components read the site instance through context: see the [components reference](reference-components.md).

The structure styles (focus-visible, screen-reader-only text, reduced motion) always apply, with or without a page template. The package's `sideEffects` lists the element modules (and all of `dist/`, where shared chunks hold registrations), so a bundle that imports an element only for its registration is not tree-shaken to nothing.

## UI build (`ui-build`)

Build step that bundles the shipped components and turns a site's component files into page templates.

- `buildUi({siteDir, outDir})` writes `<outDir>/<slug>-components-<hash>.js` (the components the site lists, see below) and `<outDir>/<slug>-templates.html`, one `<template data-<slug>="<name>">` per `<siteDir>/<projectFolder>/components/*.html|.css`, with the `.css` in a leading `<style>`. It returns `{file, templates, theme, overrides, pages, files}`.
- `buildUi` also writes one ES module per page type, `<outDir>/<slug>-<page>-<hash>.js` for `map`, `asset`, `asset-list`, `graph-detail` and `chrome`, with the chunks they share, the classic scripts `<slug>-csp-actions-<hash>.js` and `<slug>-pagefind-wasm-fallback-<hash>.js`, and `<outDir>/maplibre-gl-<hash>.css`. Every name carries a hash of the file's content.
- It then writes `<outDir>/<slug>-files.json` (`filesManifest`), mapping each logical name (the page types, `chrome`, `components`, `csp-actions`, `pagefind-wasm-fallback`, `theme`, `maplibre-gl`) to `{file, integrity}`, where `integrity` is `sha384-` and the base64 SHA-384 of the file's bytes; `files` is the same map. Last, it fills each `<!-- <slug> name… --><!-- /<slug> -->` pair in the HTML files under `outDir` with the tags for those names (see [Customise a component](howto-customise-a-component.md#how-it-gets-into-the-page)), and fails naming the page when a name is not one it wrote. Each page bundle holds the components its template places (whatever `components` lists), the add-ons config turns on (draw, ArcGIS basemaps, relations), the site's `site.ts`, awaited first, its map plugins (map page only) and page-template support. `pages[page]` gives its `classic` scripts, its `module` and every `files` entry it loads. Site-provided libraries are bundled from the site's `node_modules` and stay external only when the site has not installed them.
- A page's entries are package doors (`search/map-page`, `record/record-page`) or, for pages not yet moved, files under `assets/`. A page is built only when the site installs every package its entries come from, so a site without the search package gets no map page.
- The record page bundles the record map (`map/record-map`) when a page template under `pages/` (or the `pages` config folder) sets `map: true` and the map package is installed. With `map: true` and no map package the build warns, naming the template and line, and the page renders without the map. When the pagefind package is installed, the record page also gets the `search-navigation` add-on, which provides Pagefind's prev/next resolver and the search context. Every page but the chrome first runs core's `startConfig` with the `normaliseConfig` of `buildUi({configNormaliser})`: the Hugo adapter passes its own (`@<scope>/hugo-adapter/config`); without one it is contracts' canonical normaliser.
- `buildUi({components})` bundles one entry per listed name (`result-card`, ...); an empty or missing list bundles every default component, and an unknown name fails the build and names the valid ones. The page-template support (`page-components.ts`, which defines an element for each site-written template) is bundled only when the site has a component of its own. The CLI reads the list from site config, not `prebuild.json`: the plain adapter from `components` in `<projectFolder>/site.json` (validated with the config schema), the Hugo adapter from `params.<slug>.components` in the config `hugo config --format json` resolves (every component, with a message, if `hugo` is not installed). `components` is a build-time key; the Hugo config partial passes it to the browser block with the rest of `params.<slug>`, where nothing reads it.
- A file containing `</template>` is refused. A `.css` with no `.html` and no default component of that name is an error.
- `buildUi` imports each component through its door by package name (`componentModules`), resolved from the folder holding the packages, found from the file's own location; the site's own code resolves the packages from the site's `node_modules`. The same code runs from source in tests and inside the bundled CLI. MapLibre's stylesheet is copied only when MapLibre is installed.
- The CSP spike (`test/csp.spike.test.ts`) loads the page under the strictest policy we ship in chromium, firefox and webkit. A missing browser skips its case unless `CI` is set.

See [customising a component](howto-customise-a-component.md).

## Templates

Parses the Markdown page format into a typed, JSON-plain AST. It is type-checked with no DOM types. The format is described in [page templates](reference-page-templates.md).

- `parse(source)` returns `{page, errors}` and never throws. Every problem is an entry in `errors`, with the line it is on and the allowed forms.
- `parseFieldRule(text, line)` parses one field rule (`name_value, where use_type is Primary, else the first`). It is exported because search definitions use the same rules.
- `plan(page, graph)` takes a parsed page and a graph's JSON (the bare graph or the file's `{graph: [g]}` wrapper) and returns `{plan, errors, warnings}`. It expands each alias to its node chain, marks the cardinality-n loop steps and the list leaves that flatten, sets `repeatsOn` for groups, and checks `where` fields. The plan is plain JSON. It does not import Alizarin: empty aliases are skipped and the last of two nodes sharing an alias wins, with a warning, as in Alizarin.
- `indexGraph(graph)` and `closest(name, candidates)` are the alias index and the did-you-mean helper the planner uses.
- `parse` checks only the shape of a field target (an alias or a dotted path). Checking it against a graph is the planner's job.
- `scaffold(graph)` returns a starter template for a graph: one `###` group per nodegroup in card `sortorder`, one field line per data node. Its output parses and plans against the same graph with no errors.
- `scaffoldSearch(graph)` returns a starter search file for a graph, with every string node searchable and an empty card; `parseSearch(source)` parses one into its searchable entries and card keys (see [Define how a model is searched](howto-define-search.md#a-search-file)), returning every problem with its line.
- `convertHb(source, {model})` converts a Handlebars `*-hb.md` template and returns `{markdown, report}`. What it cannot convert becomes a `<!-- TODO -->` comment in the markdown and an entry in `report.todo`. The result parses with no errors but is not promised to render the same as the original.
- `renderPlan(resource, plan)` from the `/runtime` subpath resolves only the fields a plan names on a loaded Alizarin resource and returns sections, groups, rows, fields and values as plain data. `renderSection` renders one section, and `resolveField(resource, rule, tileId?)` resolves one field (the builder reuses it). The runtime imports nothing from Alizarin: it calls methods on the resource it is given, so any Alizarin version works.

The builder bundles templates with tsup; it and its jest tests reach the source through the `source` condition.

## CLI

The installable command. Its name comes from `brand.cliName`.

```sh
npm run build:cli
```

`scripts/build-cli.mjs` bundles `packages/cli/src/bin.ts` into `packages/cli/dist/bin.js` with esbuild, the workspace packages bundled in and every other package external. It also writes `bin` into the CLI's `package.json`; a test checks the two agree. `npm test` builds it first, because the CLI tests spawn `dist/bin.js`.

- `init` writes into the site's `package.json` what its config needs (`siteDependencies`): the CLI, core, components and Pagefind packages, the map package and the map libraries unless `map.index` is `false`, and the relations package when `relations` is set. With `--link`, the checkout provides the packages, so only the libraries are written.

- `init` sets up the project folder and never overwrites a file.
- `build` runs the builder's `etl` per source and `index`, then bundles the UI.
- `template init <model>` and `template convert <file>` wrap the template scaffolder and converter.

The builder is the one workspace the CLI finds at runtime, by resolving its package. It is run through its bin. Set `<SLUG>_BUILDER_BIN` (the brand slug in capitals) to use a different one, as the tests do.

## Tokens

The default theme as design tokens: DTCG JSON in three tiers (primitive, semantic, component) under `packages/tokens/src/default/`. It is a build-time package: it runs in Node and ships no browser code. See [how design tokens work](explanation-tokens.md) and the [token reference](reference-tokens.md).

- `buildTokens()` loads the three tier files, checks the tier rule, resolves aliases and returns `{css, tokens}`: one `:root` block of custom properties and every token with its resolved value, both in sorted order. A broken alias, an alias cycle or a token that aliases the wrong tier throws an error naming the token path.
- `npm run build:tokens` writes `packages/tokens/dist/default.css` and `tokens.json` (`dist/` is not committed).
- `npm run docs:tokens` writes the reference page from the built tokens; `node scripts/tokens-docs.mjs --check` fails when the committed page is stale.

## Hugo adapter config (`adapters/hugo/config`)

- `normaliseHugoConfig(raw)` turns the config Hugo emits into canonical config and calls contracts' `normaliseConfig`. It matches keys with case and underscores ignored (Hugo lowercases keys), moves the legacy snake_case keys listed in `legacy-aliases.json` to their canonical paths, and turns `"true"` and `"false"` in `default_show_full_asset` into booleans. A canonical key beats its legacy equivalent.
- The page bundles get it through the build: the Hugo adapter passes `@<scope>/hugo-adapter/config` to `buildUi` as `configNormaliser`, and every page entry but the chrome calls core's `startConfig` with it.
