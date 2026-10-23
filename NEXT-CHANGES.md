# Changes on the `next` line

A running ledger of what has changed on `next` compared with `master`, kept up to date on every merge. Use it to check the refactor: what to measure, what to watch for, and how to switch things off.

- Branch rules: `NEXT.md`. Decisions: `documentation/docs/decisions/`.
- Each task's diff: `../refactor-tasks/reviews/<id>-<slug>.diff`.

## Performance changes

Every change that affects what visitors download or wait for, or how long a build takes.

How to measure:
- **Bundle bytes:** `npm run verify` prints a size table per page bundle against `bench/budgets.json`.
- **Benchmarks:** `npm run bench`, then `node scripts/bench-compare.mjs`.
- **In a browser:** the network panel (requests and bytes) and the performance panel on a local site pointed at `next`.

| # | Change | Expected effect | How to measure | Switch / fallback | Status |
|---|---|---|---|---|---|
| P1 | **Bundle byte budgets** in `npm run verify` (task 008) | Stops any page bundle growing unnoticed; every increase needs a reason | verify size table | None (it's a gate) | Live on `next` |
| P2 | **Benchmarks** for search, viewport filter and asset render (008) | Catch slow-downs in the hot paths | `npm run bench` + bench-compare | n/a | On `next`; **timing baseline must be re-recorded on CI** (recorded on a loaded laptop) |
| P3 | **Unused 11 MB FGB no longer published** (`global-assets-wo-index.fgb`, task 011) | About 11 MB less in every site's output | Size of `docs/fgb/` after a build | n/a | Done |
| P4 | **Config validated at build time, not in the browser** (017) | Avoids about 11.6 KB gzip of validator on every page; the browser gets a 1.5 KB normaliser instead | verify size table; `scripts/validate-site-config.mjs` | Old `data-config` / window routes still read, with a deprecation warning | Done |
| P5 | **Manifest module** (015) | Paths come from the build manifest (`<slug>-manifest.json`). Adds 1.2–1.7 KB per bundle **and one request per page** (cached) | network panel: the manifest fetch | Falls back to today's hard-coded paths if there's no manifest | Done. Fetched once per page: bundles share one promise on `globalThis` (064). Check: network panel on the map page shows one manifest request |
| P6 | **graph-detail reads config without the manager** (018) | graph-detail +3.3 KB rather than +6 KB | verify size table | n/a | Done |
| P7 | **`ids.json` replaces one-fetch-per-result after a search** (019, 030) | Up to 300 sequential fragment requests per search become one lazily loaded file. At Quartz scale that file is about **1.54 MB raw / 760 KB gzip** (random-data worst case), parsed in about 9 ms | network panel after the first search; bench | Falls back to per-result `data()` if `ids.json` is missing | Markers no longer fetch fragments (065: 300 → 0 in the bench). **Quartz test 2026-10-21: no change in requests per search** ("hotel": 75 results, 75 fragment requests before and after; "house": 189 and 189), because the result list renders a card for every result and fetches each fragment itself. The real fix is a list that loads cards as they scroll into view (draft 076). **076 (Quartz copy, headless Chromium): "hotel" 75 results, 75 → 5 fragment requests on load; "house" 189 results, 189 → 5; scrolling the list 2000px loads 5 more.** `result-list.ts` observes the nearest ancestor that really scrolls (search bundle +1,110 B). Range requests: 062 |
| P8 | **Range-request lookups for `ids.json`** (062, planned) | Fetch only the byte ranges for the hashes a search needs, instead of the whole file | network panel: `206 Partial Content` requests and their bytes | Whole-file load (P7) as the fallback | **Dropped (Stu, 2026-10-21)**: see "Direction: retire ids.json" below |
| P9 | **Slim FGB option** (016) | FGB 8× smaller: Quartz about 10 MB → 1.2 MB, region read 1.65 MB → 0.2 MB, about 1.7× faster to read | ADR 0005 table; bench | Builder option `slimFgb`, **off by default** | Off. Markers no longer read the FGB at all (065 draws them from the Flatbush index), so the slim FGB is only for the asset-page map; making it the default is a section 4 call (041) |
| P10 | **Fragment loader** (016) | Card-by-hash without a search (replaces the broken `getDocByHash`) | bench; +781 B map / +598 B search | n/a | Done |
| P11 | **Components bundle** (Lit + DOMPurify, 022/057/077) | about 28 KB gzip **when used**, the same for every site. A site adds only its own component files as page templates. Not on any live page yet | `buildUi` output size; size of `<slug>-templates.html` | Pages don't load it yet | Built, not wired in |
| P12 | **Alizarin (4.2 MB WASM) off the search/map page** (draft 036, section 3) | The map page stops downloading Alizarin it only uses for slugs. **Likely the biggest single win** | verify size table (search bundle); network panel | n/a | **Done (036)**: search bundle 568,338 B to 89,284 B minified; map bundle never had it, and a test now guards both |
| P14 | **Search bundle grew to 185 KB gzip** (from 79 KB on Quartz's old Alizarin), because `next` uses Alizarin 2.0.0-alpha.130 and the search page bundles it for slugs (Quartz test copy) | Regression to remove | verify size table; network panel | n/a | **Done (036)**: search bundle back to 89,284 B minified (was 568,338 B), no Alizarin JS or WASM fetch |
| P15 | **Basemap presets resolved in the map bundle** (060) | A zero-config site gets a working OpenFreeMap map instead of a blank one. +744 B on the map bundle; one style fetch to `tiles.openfreemap.org` plus its tiles | verify size table; network panel | List full basemap objects in config to avoid presets | Done. **Check the site's CSP allows `tiles.openfreemap.org`** |
| P16 | **Planned page render** (025): reads only the fields a page template names, tile by tile, instead of walking the whole record | Bench (direction only, noisy laptop): first content ~3 ms → ~1.5 ms, full render ~3 → ~2.1–2.5 ms, WASM calls 621 → 479 (largest) / 694 → 654 (typical). **Heap kept per render worse: ~5 KB → 13–15 KB**, apparently held by Alizarin after tile-filtered `getValuesAtPath` | `npm run bench` (`render planned:` rows, `render-measures.json`) | Not used by any page yet; the asset page keeps today's render | Built, **not adopted**: wait for the Alizarin batch call (C11) or an explanation of the heap figure |
| P17 | **`flatbush.json` carries each point's map category** (070) | Third column `[hash, regcode, category\|null]`, so the map page can draw markers from files it already loads (065 reads it). Cost on the first map load, 5,000 synthetic points: 2 columns 135.1 KB raw / 56.4 KB gzip; with `null` 160.1 KB / 57.2 KB (+25 KB raw, +0.8 KB gzip); with 8 repeated categories 177.0 KB / 61.2 KB (+41.9 KB raw, +4.7 KB gzip). Synthetic test fixtures: +5 bytes raw per row (`,null`) | `bench/synthetic.ts` points, `JSON.stringify` and `gzipSync` of the rows; `flatbush.json` size after a build | Old two-column files still validate; the browser tells builds apart by row length | Builder half done; browser side is 065 |
| P18 | **Filter labels from the manifest** (068) | Fixes a 404 on `/map/` (labels were fetched from a page-relative URL, so pills showed raw slugs), and skips the request when a build has no labels. +113 B on the search bundle | network panel on `/map/`: one request to the manifest's labels path, or none | No manifest: root-relative `/pagefind/filter-labels.json` | Done |
| P13 | **FGB property columns** (live-site finding) | FlatGeobuf keeps only the columns present on the first feature, so `category` can vanish | Inspect a built FGB | n/a | Recorded in `LIVE-MAINTENANCE.md`; fix pending |
| P19 | **Selection-polygon filter reads points from the index** (088) | A search with a polygon drawn no longer fetches a fragment per result to read its location: fragment requests per polygon search, 1000 results: 1000 → 0 (bench). Search bundle +90 B | bench table "fragment requests per polygon search"; network panel `.pf_fragment` count with a polygon drawn | `data()` for hashes the index lacks (old two-column `flatbush.json`) | Done. **Quartz test copy (orchestrator, 2026-10-21): "house" with a polygon over Queensland, 189 results either way; fragment requests 189 → 5** (the 5 are the visible cards, 076) |
| P20 | **Search context parsed once per query string** (038) | Repeated `getSelectionPolygon()`/`getSearchParams()` calls no longer re-read and parse sessionStorage: "search context: 3 reads, 300 stored refs" 0.250 ms to 0.003 ms; "search context: 10 map moves" 1.020 ms to 0.012 ms (medians of 3 runs, laptop). Page bundles 330-344 B smaller | bench rows "search context: ..." (`npm run bench`, `node scripts/bench-compare.mjs`) | None | Done. Browser check (two-bundle map page, prev/next, back) not run here |
| P21 | **Basemap, config and overlay code moved into the map tool; ArcGIS stays in the map bundle** (051) | Map bundle +48 B for the move. The ArcGIS loader plus `@esri/maplibre-arcgis` adds 52,757 B to the map bundle when the library is bundled (loader alone 1,788 B), over the 10,000 B threshold. A separate bundle was rejected: the library imports `AttributionControl`, `MercatorCoordinate` and `LngLatBounds` from `maplibre-gl`, so a stand-alone bundle carries a second copy of MapLibre (1,106,221 B). Stu chose not to split; task 128 can revisit | verify size table; the `arcgis` size measured by bundling `packages/map/src/basemaps/arcgis.ts` with the library not external | None | Done |
| P22 | **Polygon drawing is a map feature switched on by `map.features`** (053) | Map bundle +1,137 B (draw code moved into `packages/map/src/draw.ts`, runner and config added; the other bundles +37 B each from the larger generated config). Draw stays in the map bundle, so `map.features: {}` stops it being set up, not downloaded. `draw.ts` alone is 3,134 B minified; `@mapbox/mapbox-gl-draw` is site-provided and its dist file is about 62,565 B, so a split would save about 65 KB on pages with drawing off. Hugo cannot split a bundle and a second bundle would carry its own MapLibre copy (see P21); 128 can revisit | verify size table; bundle `packages/map/src/draw.ts` with the library external for its own size | `map.features: {}` | Done |

### Direction: retire `ids.json`, use what pages already load (Stu, 2026-10-21)

Drop `ids.json` (P7) and range requests (P8). Don't add another index. With these changes no page fetches fragments in bulk:

| Page / action | Fragments fetched |
|---|---|
| Search results | the 5–10 cards in view (076) |
| Map browse, no search term | the cards in view; the slim FGB (P9) gives hash, regcode and filters only |
| Map markers | none: points and categories from Flatbush (065/070) |
| Marker popup | 1, on click |
| Click a result | none: save the hash list and position |
| Asset page prev/next | 2, the neighbours, via `loadFragment` (P10); often already in the browser cache from the results page |

To build (needs specs):
1. **Markers keep the Pagefind hash, not the slug.**
   - The popup loads the fragment when the marker is clicked.
   - Duplicates are removed by hash.
   - With no per-marker fetch, the 300 `maxMapPoints` cap becomes a rendering choice, not a network one.
2. **Prev/next: when a result is clicked, save `{buildId, hashes, position}` to sessionStorage.**
   - The asset page fetches only the two neighbouring fragments.
   - "Result N of M" comes from the position and the list length.
   - If the manifest's `buildId` has changed, prev/next is hidden.
   - **This stores a hash, which is an exception to ADR 0001** (recorded there).
3. **Make the slim FGB the default.**
   - The full FGB is only read in bulk when the map is browsed with no search term (`mapOnly`, `packages/core/src/search.ts`). Range requests still bring every feature in view, properties included: 1.65 MB against 0.2 MB per region read in the benchmark.
4. **Remove `ids.json`** from the builder and `assets/ids.ts`. **Done (145, 2026-10-23).**

Phil (2026-10-21) argued that duplicated FGB data is cheap because of range requests. That holds for popups, which read a tiny area, but not for map browsing, which reads the whole viewport.

**If the stored hashes cause problems** (prev/next hidden after deploys, wrong neighbours), look for alternatives. The fallback is the earlier `{id, slug}` list built from `data()`, capped at about 300 results.

Check first, on the Quartz test copy: delete `ids.json` and count `.pf_fragment` requests for "house". Next already falls back to `data()` when it's missing.

## Merged tasks (plain English)

- **001** Isolated `next` from live sites: `/v3` Go module, tag check, no deploy workflows.
- **002** Empty contracts package (shared types and schemas).
- **003** Product name in one brand file, plus a check and a rename script.
- **004** Docs site moved into `documentation/`; name via `{{ product }}`.
- **005** Builder moved in (`packages/builder`), with history and no tags.
- **006** Synthetic fixture dataset (no client data).
- **007** Frontend test setup: unit, browser (Playwright) and accessibility (axe).
- **008** Bundle budgets and benchmarks (P1, P2).
- **009** 16 decision records.
- **010** Frontend config bug fixes (map icons, mobile zoom, collapsed nodes, debug flag); dead files removed.
- **011** Builder fixes: unused FGB gone (P3), configured filters kept for map-only filtering.
- **012** Schemas for every build output, plus a Node validator.
- **013** One config schema, basemap presets, and key normalising (handles Hugo's lowercasing).
- **014** Builder writes and checks a build manifest; registers sorted by name.
- **015** Frontend reads paths from the manifest, with fallbacks (P5).
- **016** Slim FGB spike, off by default (P9, P10).
- **017** Config in one JSON block per page; validated at build time (P4).
- **018** Entry bundles read the config block, not Hugo `@params` (P6).
- **019** Builder writes `ids.json` and fails on records with no ID (P7).
- **022** Components package: plain-HTML binding and the result card (P11).
- **023** Markdown page-template parser (`packages/templates`): turns the new page format into a typed structure, with line-numbered errors.
- **024** Page-template planner: resolves each field alias to its path in the graph, finds repeating groups, suggests the closest alias on a typo.
- **025** Page-template renderer: turns a plan into plain data (sections, groups, rows, values), matching today's render on 310 values across 35 test records (P16).
- **026** Starter page templates generated from a graph, and a converter from the old Handlebars templates (converts what it can, leaves marked TODOs with a report).
- **027** Search definition: an optional `search/<model>.yaml` per model sets what is indexed, card fields, filters and thumbnail by field alias; anything it leaves out falls back to today's `prebuild.json` settings. Search weights are checked but not applied until Pagefind 1.5 (021).
- **028** Command-line tool (`packages/cli`): `init` sets a site up (config, search definitions, starter page templates), `build` runs the builder then the components bundle, `template init/convert` make and convert page templates.
- **029** Golden-output tests for the builder.
- **030** Search and navigation store stable IDs; prev/next slug bug fixed (P7).
- **031** Check that packages stay splittable.
- **032** Malformed search URLs no longer break search.
- **033** The contracts package exports the runtime interfaces core and plugins are written against (`CoreApi`, `SiteInstance`, `SitePlugin`, providers, events, extension points) from a `./runtime` entry that needs no generated files.
- **034** New `packages/core`: the headless core package (no DOM types allowed), importing only the contracts' runtime entry. Empty for now; section 3 fills it.
- **035** Core reaches the browser bundles through Hugo module mounts (`assets/@<scope>/core`, `…/contracts`); verify, tests and Hugo share one alias list. `slugify` moved into core as the proof. Search bundle unchanged after marking `brand` pure.
- **036** Search no longer loads Alizarin: `slugify` is a small local module, the search bundle drops from 568,338 B to 89,284 B (minified) and no longer fetches the 4.2 MB WASM. A test fails if Alizarin returns to the search or map bundle.
- **037** Search URL parameters and prev/next navigation live in core (`parseSearchParams`, `buildSearchUrl`, `neighbours`); `searchContext.ts` only calls them. Behaviour unchanged, including the history-entry quirk (fix: 089).
- **038** The search context lives in core and is parsed once per query string (3 reads with 300 stored results 0.25 → 0.003 ms; 10 map moves 1.02 → 0.012 ms, P20). Bundles shrank ~340 B each. Checked on Quartz: search → open → Return to Search keeps the term and all results.
- **040** One site instance in core (`createSiteInstance`: a registry plus events) replaces the seven window promises in `managers.ts`; bundles share it through a `Symbol.for` key. Asset, asset-list, map and search bundles each ~1.1 KB smaller. Quartz pages checked.
- **041** The spatial index (Flatbush + FlatGeobuf) is a core provider (`loadSpatial`/`createSpatial`); `fbwrapper.ts` delegates to it with the same surface. Quartz checked: identical results and requests before and after. Map +289 B.
- **042** The map viewport (bounds, the in-view set, the record cache, polygon clipping) is a core module; `fbwrapper.ts` delegates to it. Quartz checks identical. Map +316 B. Behaviour change: with the polygon off screen and no term, the in-view list is now empty instead of the previous area's records. Bench (quiet machine, 3 runs each): map pan 0.044 ms before 042 vs 0.051 ms after, viewport region 0.074 → 0.068 ms, all 0.488 → 0.449 ms: no regression. The same rows fail against `bench/baseline.json` before 042 too, so the baseline (recorded on a loaded laptop) needs re-recording (P2).
- **043** The search decision (gates, cache, viewport intersection, polygon filter, cap) is core's `createSearch().run()`; `search.ts` is a shim. Quartz and demo checks identical. Search +438 B.
- **044** Pagefind access is a core provider (`createFragmentLoader`, `pagefindTextSearch`, the `.txt` fallback for blocked binary files); the dead `getDocByHash` is gone. Quartz search identical.
- **045** Loading a record through Alizarin is a core provider (`createRecords`: memoised init, `load(slug)` with 085's metadata fallback). Asset pages checked on Quartz and the demo (point and multi-geometry records).
- **046** The asset-list and graph pages load records through core's `createRecords` too. Asset-list identical on Quartz (1,798 records). Each of those bundles +~2.5 KB.
- **047** New `packages/ros-madair`: the relations provider (`createRelations`), ported from `assets/relations.ts` on the v1 engine, memoised per provider; `window.sparqlStore` is gone. Not wired into pages yet (048).
- **048** Asset and graph pages get relations from the Rós Madair package (`createRelations`); `window.sparqlStore` is gone; map and search bundles never include it (tested). Demo asset pages and prev/next checked. Asset +606 B, graph-detail +2 KB.
- **050** Plugin machinery in core: the site instance has `extend`/`extensions`/`use` (version check, errors become events). Basemap loaders and overlay types use extension points; no feature library moved yet. Quartz and demo maps identical. Bundles +0.6–0.9 KB.
- **055** Fixtures run through the builder unpatched.
- **056** Page templates in `pages/` are compiled at build time to one JSON plan per model (`page-plans/<graphid>.json`), listed in the manifest; template errors stop the build with file and line.
- **057** ui-build: per-site component overrides (P11).
- **058** Card fields: the manifest lists each model's card fields and types; a site's `result-card.html` override is checked at build time against them (unknown field names fail with a did-you-mean). Builder warns when a model's average card passes 2 KB.
- **060** Basemap preset names (osm, openfreemap-*) expand in the map; a site with no map config gets a working default map.
- **061** Asset-page config reads moved to a small module and tested (24 tests; +111 B asset bundle).
- **063** `bench-compare` no longer drops the first results file when `--wasm` is not given.
- **064** The manifest is fetched once per page, shared by every bundle on it (was once per bundle).
- **065** Map markers are drawn from the spatial index and `ids.json` without fetching each result; popups load their text when opened. Old two-column builds keep the old path.
- **066** No more false "unknown graph" warnings: one shared graph-name normaliser for validation and matching.
- **067** A failed data build no longer leaves an empty `.pi` file: the file is written to a temp name and only replaces the old one on success.
- **068** Filter labels load from the path in the manifest (root-relative fallback), so they no longer 404 on pages below the site root; sites with no labels file make no request (P18).
- **069** Sites using `nodeConfig` (camelCase, as Quartz does) get it into the config block; Hugo lowercases it to `nodeconfig`, which the partial now reads. A Hugo-run test covers it.
- **070** `flatbush.json` rows gain a third column, the map category, so markers can pick their icon without fetching the record (P17). Old two-column files still validate.
- **072** Test data stores concept value IDs, as real Arches data does, so concept fields resolve to labels.
- **073** The built builder CLI starts again (broken since 027 by a bundled CommonJS library); a test now starts it.
- **075** Dynamic filters work again (Quartz's Category: 0 → 1,798 of 1,798 records on the test copy) and descriptor recomputation no longer fails for every record. Same bug is live: see LIVE-MAINTENANCE.md.
- **076** The result list fetches a record only when its card scrolls into view: on the Quartz copy "house" (189 results) went from 189 fragment requests to 5 on load (P7).
- **077** Components are plain Lit (`static styles`, `render()`); a site customises one with a `<template data-<slug>="name">` in the page, generated from `components/<name>.html` + `.css` by a Hugo partial or `buildUi`; its CSS is scoped to the component. One components bundle for every site (078 folded in).
- **079** A search definition with an empty or missing card no longer breaks result cards: the excerpt falls back to the index template, and `init` no longer writes `card: {}`.
- **080** `init` scaffolds what a Hugo site needs (base and home layouts, search and asset pages) when a Hugo config exists, prints the full mounts snippet (with `noJSConfigInAssets`), and the CLI bin is executable.
- **081** The package ships default Handlebars templates (result card, filter list, map dialog, asset section) that work without any theme: one card per result, no inline handlers, styled by the package CSS.
- **082** `build --out <dir>` puts everything in that folder (etl gained `--site`, default `docs`), and slugs use `slugPrefix` from `prebuild.json` instead of the file name.
- **083** `build` precompiles the Handlebars templates into `<out>/js/precompiled-templates.js`, taking each template from the site if it has one and from the package defaults otherwise.
- **084** `maplibre-gl` is a declared dependency of the package; a test fails if the frontend imports anything undeclared (known exceptions listed, the list can only shrink).
- **085** The asset-page map falls back to the record's own geometry/location (already in every record) when a site has no `location_data` node, so non-Quartz sites get a map pin; Quartz's route is unchanged. +470 B asset bundle.
- **086** Test data sits on land in Northern Ireland (inside the demo's map view) instead of the Atlantic; the search instructions hide once results show; the map cover hides on unthemed sites.
- **088** A search with a drawn polygon reads each result's point from the spatial index instead of fetching it: Quartz "house" over Queensland 189 → 5 fragment requests (P19).
- **089** One browser history entry per search change; map moves replace the current entry; the URL now carries the search term (before, each search pushed two entries and the URL stayed empty). Quartz checked. Back does not yet re-run the search (no popstate handler; follow-up).
- **090** Previous/Next on asset pages work again (broken for months: an empty filter set counted as a change, and the asset page dropped the search params from its URL). Checked on the demo: "Result 2 of 10" with working links.
- **091** `packages/core` and `packages/ros-madair` are plain folders of source and tests (no package.json, tsconfig, test config or README); imported by scope alias; core's no-DOM check is `npm run typecheck`; README notes moved to `reference-packages.md`. Bundles byte-identical; Quartz copy and demo build.
- **092** `components`, `ui-build` and `templates` are plain folders; the CLI keeps only a `package.json` for its `bin` and is bundled by `scripts/build-cli.mjs` (`npm run build:cli`). Tests run from the root projects (472 + 2 skipped). Bundles byte-identical; the demo builds its components bundle (82 KB) through the bundled CLI.
- **093** `contracts` is a plain folder; the builder resolves it from source (tsconfig `paths`, jest mapper, tsup), `ajv` and `json-schema-to-typescript` move to the root, and a `bundle-contents` test keeps `validate-outputs`/`ajv` out of every page bundle. Packages project 321 (2 skipped), builder 107/107; bundles byte-identical; Quartz search 189 results / 5 fragments, prev/next unchanged; demo search 10 results.
- **133** `packages/map/` holds the map logic (`spatial.ts`, `viewport.ts`, `polygon-filter.ts`); core has no Flatbush, FlatGeobuf or Turf. `createSearch` takes an optional `filterPolygon`, which the map bundle provides on the site instance. Search bundle 89,862 → 85,026 B; map +5,120 B (Turf moved with the filter). The name check now treats a Hugo mount target as a package reference (`hugo.toml` baseline 4 → 1). Tests 531 (2 skipped). Quartz: polygon search 189, map-area search 126/189.
- **136** A site lists its components in `prebuild/prebuild.json` (`"components": [...]`); an empty or missing list bundles every default, an unknown name fails the build. `page-components.ts` (site-defined elements) is bundled only when a site has a new component of its own. Bundle 81,791 B for `['result-card']` and for the empty list (no saving yet: result-card needs marked and DOMPurify). Tests 531 (2 skipped); demo search 10 results.
- **134** The site instance keeps only `provide`/`get`/`on`/`emit`; `use`, `SiteInstance` and `SitePlugin` are gone. Basemap and overlay types register through `mapRegistry(instance)` in `packages/map/src/registry.ts` (shared on the instance, so a site script can register before or after the map config). `howto-write-a-plugin` became `howto-add-a-basemap-or-overlay`. Budgets lowered to measured (search 84,445 B). Tests 529 (2 skipped; 8 plugin cases deleted, 4 registry cases added). Quartz: QLD basemap and asset map unchanged.
- **135** Rós Madair is its own bundle (`assets/relations-entry.ts`), included by `partials/<slug>/relations.html` only when `params.ros_madair` is set, before the asset or graph-detail script; those pages `get('relations')` from the instance. Asset bundle -3,085 B, graph-detail -1,389 B, relations bundle 8,287 B. Tests 533. Demo: off = no relations script, banner hidden, no errors; on (config overlay) = relations script before asset script.
- **117** `init` writes `content/accessibility.md`: a draft accessibility statement in the UK public-sector structure (nine sections, EHRC and ECNI, compliance "NOT YET ASSESSED", `draft: true`), never overwriting an edited one. How-to added.
- **138** Hugo-only folders (`layouts/`, `i18n/`, `static/css`, `static/js`) moved unchanged into `adapters/hugo/`; root `hugo.toml` mounts point into it, `go.mod` stays at the root. `debug/` and `content-debug/` stay (own Go module). Quartz site and demo output byte-identical to before (manifest buildId and the demo's record tile order excepted, both random per run).
- **140** The preindex (`assetMetadata`, `registriesSet`) is loaded once by the builder (`preindex-loader.ts`) before the emitters; only the spatial emitter still reads the Pagefind emitter's result. Quartz `index` outputs identical old vs new on the same etl output (Pagefind filter value order and buildId vary run to run, old and new alike). Builder tests 109.
- **141** Builder emitters became `Indexer`s (`configSchema`, `requires`, `build` returning `IndexOutput`), run in `requires` order; the build writes `indexes.json` (validated by `validateIndexes`). Quartz `index` outputs identical old vs new apart from the new `indexes.json` (pagefind: ids, text; spatial: features, registerIndex, spatial, spatialIds). Builder tests 111.
- **139** The CLI is the main module; `adapters/hugo/cli.ts` (Hugo scaffolding and mounts, moved from `init.ts`) and `adapters/plain/cli.ts` (`buildUi`) implement `Adapter`, picked by `--adapter` or by whether the site has a Hugo config. Orchestrator fix: the Hugo adapter keeps `buildUi` as its bundle until 108, and `.gitignore` no longer hides `adapters/hugo/`. Demo output identical to before (new `indexes.json` aside). Named changes: `init` on a non-Hugo site no longer prints the Hugo hint; an unknown `--adapter` errors.
- **137** `pagefind.ts` and `search.ts` (`createSearch`) moved unchanged from core to `packages/pagefind/`; `PolygonFilter`/`Viewport` types moved to contracts so the map no longer depends on search. Bundle sizes unchanged. Quartz: search 189, polygon 189, map-area 126/189; demo: search 10, prev/next Result 2 → 3 of 10.
- **147** The component list is site config: `components` in `config.schema.json`; the plain adapter reads `<projectFolder>/site.json` (written by `init` for plain sites), the Hugo adapter reads `params.<slug>.components` via `hugo config --format json` (all components if Hugo can't be run). `prebuild.json` no longer carries it. Page budgets +13 B each (the normaliser's new key). Demo: same pages and components bundle size (81,791 B); page bundle fingerprints change with the +13 B, and the components bundle's bytes changed at the same size (cause not pinned down: its sources did not change).
- **143** Prev/next is a generic navigation context in core (`{source, buildId, refs, position, slug, backUrl}`); each tool provides a resolver (`navigation:<source>`, checked with the new synchronous `has()` on the instance). `url-params.ts` moved to the Pagefind tool; `search-context.ts` is gone. Search saves the context on result click. Demo (same tab): Result 2 of 10, 2 fragment loads, next 3 of 10, prev 2 of 10. Budgets: asset +631, map -684, search -568, others +38.
- **142** The Pagefind indexer moved to `packages/pagefind/src/indexer/` and the spatial indexer (`flatbush.ts`, `locations.ts`, `spatial.ts`) to `packages/map/src/indexer/`, as renames; the builder imports them by alias, `native-reindex` and the `ids.json` writer stay in the builder, and root type-checks exclude `indexer/`. Quartz `index` outputs identical old vs new; polygon 189, map-area 126/189, basemap unchanged.
- **144** The map indexer keys on record ids by default and needs no Pagefind; `indexes.map.join: pagefind` in prebuild.json keeps today's hash rows (`indexes.json` `client.key` says which). Quartz test copy set to join: index outputs identical old vs new, polygon 189, map-area 126/189. Demo without join: record-keyed rows, map draws, search 10, no errors. Limit: record keys don't intersect Pagefind results, so pages with both use join.
- **145** `ids.json` is gone: the builder no longer writes it, markers keep the Pagefind hash (popup loads its fragment on click), prev/next uses the navigation context. `searchresults` carries `{slugs, hashes}`; an extrusion overlay with `idProperty: hash` matches hashes (same-build overlays only). Core `neighbours` removed. Quartz and demo: no `ids.json` request; search, polygon, map-area, prev/next unchanged; result cards open in the same tab (5ec5a2b).
- **146** One graph config: `graphs.<graph>.fields` use the page-template field rules (a single alias expands to its path once per graph at config load) with new qualifiers `the first` (default; first tile by sortorder), `all`, `then <path>`; filters, geometry, thumbnail, card, registries and text name fields; `indexes.map.category` names the map category. Old keys and `search/*.yaml` fail with a pointer to MIGRATION-NOTES item 10. Full Quartz data, old builder + old config vs new builder + migrated config: record metadata identical for all 1,798 (Category 1,798/1,798), Pagefind filter values, `indexes.json` and map rows identical; only tile-order noise in content. ETL timing interleaved (4 pairs): median 39.5 s old vs 39.6 s new (+0.2%).
- **100** Design tokens: `packages/tokens` builds three DTCG tiers (`buildTokens()`, `npm run build:tokens` → `dist/default.css`, `tokens.json`), with alias/cycle/tier checks and a generated reference page. Includes all 23 map values (component tokens `map.*`; primitives `map-raw.*`, semantic `map-default.*`) and layout widths. Values with no repo source (status colours, focus, font stack, aside width) use GOV.UK or starting values, listed in `explanation-tokens.md`. No page uses them yet (102).
- **108** Components get the site instance through `@lit/context` (`instanceContext` keyed `Symbol.for(<slug>:instance)`, `provideInstance`, `consumeInstance`); `components-bundle.html` builds one deduplicated bundle per page (one Lit); components are mounted for Hugo. +3,876 B when used; no page uses it yet.
- **102** Components take values from tokens (`token('a.b')`); a scan fails on colour literals, viewport media queries and unknown token names in components and map sources.
- **148** Removed unread config keys (`plugins`, `timeToShowLoadingMs`, `configVersion`, `map.center/zoom/mobileZoom`, `sources[].public`) and the unread `params` the Hugo partials passed to `js.Build`; six page bundles 116 B smaller. Quartz and demo checks unchanged (refactor-tasks/checks/site-checks.mjs).
- **149** Each part declares its own site config keys in `packages/<part>/schemas/config.part.json` (core, pagefind, map, components, ros-madair); `compose-config-schema.mjs` builds `config.schema.json` and fails on a key declared twice. Validation and defaults identical; generated tables differ in key order only. Quartz and demo checks unchanged.
- **150** The builder runs the indexers `prebuild.json` lists (`indexes.<name>`, `use` = built-in or site module; pagefind and map run unless set `false`), each entry checked against its indexer's `configSchema` before anything runs. `slimFgb` moved to `indexes.map.slimFgb` (old key fails, MIGRATION-NOTES 12); `allowMissingIds` stays core and the id check now runs before any indexer writes. Tool indexers no longer import builder internals (they get `config`, `preindex`, `permittedModels`, `filterNames` from the context). Quartz index outputs identical old vs new; builder tests 126.
- **151** Hugo's config quirks (legacy key aliases, lowercased keys, `"true"` strings) moved from contracts to `adapters/hugo/config/`; contracts handles canonical config only. Config blocks on Quartz and the demo byte-identical; site checks unchanged. Page bundles +221 to 226 B.
- **051** Basemap loaders (raster, style, ArcGIS) and overlays moved into `packages/map/src/{basemaps/,config.ts,overlays.ts}`; `MapFeature` interface in `feature.ts`; registry is `basemap-loader`, `overlay-type`, `map-feature`. ArcGIS stays in the map bundle (Stu, option 1: +52,757 B bundled vs about 1.1 MB as a separate bundle, which would duplicate MapLibre). Quartz QLD basemap and site checks unchanged.
- **109** `<prefix>-result-list`: lazy result list component (`ids`, `load`, `focusId`), loading cards only as they scroll into view, with a guard against superseded ids; a failed load rejects as in 076. Added to the default components. Not used by any page yet (110 wires it to the store).
- **053** Polygon drawing is the first `MapFeature` (`packages/map/src/draw.ts`, kept out of the barrel because it imports the site-provided library), run by `runFeatures` from `map.features` (default `{ draw: {} }`). Stays in the map bundle (+1,137 B; splitting would save about 65 KB on pages without draw, revisit in 128). Draw button now has `aria-label`/`aria-pressed`. Quartz: draw toggles pressed, a drawn polygon goes in the URL and filters results (20/189); site checks unchanged.
- **153** Map helper modules moved into `packages/map/src/` as they were (controls, icons, marker image, touch, flatbush manager, markers; popup, reset control, layer manager and CSS vars cut out of `assets/map.ts`), reached through a small `MapHost`. `buildMarkers` imported by path so the search bundle stays free of flatbush/flatgeobuf. Map +401 B, search +8 B. Quartz and demo checks unchanged, draw included.
- **118** The contracts package defines the builder's interfaces (`Source`, `Stage`, `Emitter`, `BuildContext`, `SourceRecord`, `IndexEntry`), type-checked in its tests. Section 8 builds on them.
- **119** The builder's 330-line `processAsset` is nine named record stages (`packages/builder/src/stages/`) run in order; output byte-identical (golden snapshots unchanged).
- **120** The builder reads Arches exports through a `Source` (`ArchesExportSource`) and one record runner (`runRecords`); output byte-identical. Full Quartz etl not slower (66 s / 45 s vs 69 s / 63 s).
- **121** The builder's search and spatial outputs are emitters (`pagefindEmitter`, `spatialEmitter`, `runEmitters`) and the manifest is built from what they return. Quartz index output byte-identical.
- **122** Every remaining reindex step is an emitter; `reindex()` is a short runner over `defaultEmitters`/`archesEmitters`, and the duplicate `initialize()` calls are gone. Quartz index output identical.

## Needs a person / not yet proven
- Quartz has been run against `next` as a local test copy (`../test-sites/quartz-next/run.sh`, http://127.0.0.1:8091/map/): map, search and asset pages work. Catalina hasn't been tried. Site-side changes needed are in `MIGRATION-NOTES.md`.
- CI-only checks (benchmark workflow; Firefox/WebKit CSP checks) run once `next` is pushed.
- 020/021 (Pagefind 1.5 fork release and upstream PR) are held for approval.
