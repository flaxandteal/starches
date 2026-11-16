# Refactor map: where the old code went

This page shows where every part of the old code moved to on the `next` line, what changed on the way, and why. It is the case for the structural change. Nothing here argues for a rewrite: the rule since 2026-10-21 is "move, don't rewrite", and any change in behaviour must be a named bug fix or a measured gain.

**What it is compared against.**

- **Frontend, layouts and scripts:** `origin/master` at `5e74c27`, the commit `next` was cut from (2026-10-19). Use `git diff 5e74c27 next`. The local `master` branch in this checkout is six commits behind (`7303790`), so `git diff master...next` wrongly shows five live commits (`e2274df`, `55d679e`, `07c36b3`, `d26327b`, `15fb92c`) as refactor changes. They are not: they were already on `origin/master`.
- **Builder:** master never had it. It came from the separate builder repository by subtree in task 005 (`646fa35`). It is compared against its state at that merge.
- **Core in detail:** [core-justification.md]({{ config.repo_url }}/blob/next/documentation/core-justification.md) maps every function in `packages/core/src/`. This page does not repeat it.

Task numbers (`030`, `119`, ...) refer to `.claude/tasks/<id>-*.md`. Each has the goal, the changes, the worker's notes and the review rounds. Per-task diffs are in `refactor-tasks/reviews/<id>-<slug>.diff`. Performance rows (`P1`-`P20`) are in `NEXT-CHANGES.md`.

## 1. Summary

| Area | Old location | New location | Kind | Tasks |
|---|---|---|---|---|
| Search URL params, prev/next, search context | `assets/searchContext.ts` | `packages/pagefind/src/url-params.ts` and `navigation-source.ts`, `packages/core/src/navigation.ts`; shim in `packages/pagefind/src/page/search-context.ts` | moved + fixed | 030, 032, 037, 038, 089, 090, 143, 225 |
| Search decision (gates, cache, viewport join, polygon, cap) | `assets/search.ts` | `packages/pagefind/src/search.ts`; shim in `packages/search/src/search.ts`. The polygon filter moved to `packages/map/src/search/polygon-filter.ts` | moved + fixed | 036, 043, 088, 133, 225 |
| Site-wide promises ("managers") | `assets/managers.ts` | `packages/core/src/create-instance.ts`; shim in `packages/core/src/page/managers.ts`, the map getters in `packages/search/src/managers.ts` | moved + new | 040, 050, 225 |
| Spatial index and map viewport | `assets/fbwrapper.ts`, `assets/map.ts` | `packages/map/src/search/` (`spatial.ts`, `viewport.ts`, `flatbush-manager.ts`) (was `assets/fbwrapper.ts`); markers, icons, popup and layer manager in `packages/map/src/layers/`, controls and reset control in `features/` | moved + fixed | 041, 042, 133, 153 |
| Pagefind access | `assets/pagefind.ts`, `assets/search.ts` | `packages/pagefind/src/pagefind.ts`; `assets/pagefind-fragment.ts` | moved + fixed | 016, 044 |
| Loading a record through Alizarin | `assets/asset.ts` | `packages/core/src/alizarin.ts` | moved | 045, 046, 085 |
| `slugify` | Alizarin, via `assets/alizarin-loader.ts` | `packages/core/src/slugify.ts` | moved | 035, 036 |
| Relations (Rós Madair) | `assets/relations.ts` | `packages/ros-madair/src/index.ts`; renderer left in `assets/relations.ts` | moved | 047, 048 |
| Page config (defaults, Hugo key lowercasing) | `assets/config.ts`, Hugo `@params` | `packages/contracts` (schema, normaliser), `layouts/partials/<slug>/config.html`, `packages/core/src/page/config-block.ts` and `config.ts` | moved + fixed | 013, 017, 018, 069, 225 |
| Output paths | hard-coded in each bundle | build manifest, read by `packages/core/src/page/manifest.ts` | new | 014, 015, 064, 068, 225 |
| Builder per-record work (`processAsset`) | `etl.ts:88-417` | `packages/builder/src/stages/*.ts` | moved | 119 |
| Builder input loop (`buildPreindex`) | `etl.ts:462-597` | `sources/arches-export.ts`, `run-records.ts` | moved | 120 |
| Builder index steps (`reindex`) | `reindex.ts`, 680 lines | `emitters/*.ts`, `run-emitters.ts`; `reindex.ts` is 41 lines | moved | 121, 122 |
| Builder as a whole | separate builder repository | `packages/builder` | moved | 005 |
| Shared types, schemas, validators, brand | none | `packages/contracts` | new | 002, 003, 012, 013, 033, 118 |
| Markdown page templates | none (Handlebars only) | `packages/templates` | new | 023-026 |
| Web components, component build | none | `packages/components`, `packages/ui-build` | new | 022, 057, 077 |
| Command-line tool | none (sites called the builder by hand) | `packages/cli` | new | 028, 080, 082, 083 |
| Test data | client data only | `packages/fixtures` (synthetic) | new | 006, 055, 072, 086 |
| Checks: bundle budgets, benches, name check, package boundaries | none | `scripts/`, `bench/`, `test/` | new | 003, 007, 008, 031 |
| Docs site | separate docs repository | `documentation/` | moved | 004 |
| Dead files and outputs | `assets/map_old.ts`, `assets/querystring.ts`, deploy workflows, unused FGB, empty `.pi.assoc` | gone | removed | 001, 010, 011 |

## 2. Frontend: `assets/` to core and shims

### The core side, in one paragraph

[core-justification.md]({{ config.repo_url }}/blob/next/documentation/core-justification.md) classes every function in `packages/core/src/`: **21 moved, 13 moved and fixed, 16 new**. Each fix names its bug or its measurement. The new items are mostly the plugin and event machinery (040, 050) and small helpers. It ends with fifteen open questions (Q1-Q15) for the tidy pass. Section 6 below lists the ones that are new code with no caller.

### What happened to each file in `assets/`

Master had 40 files in `assets/`. On `next`:

| Outcome | Count | Files |
|---|---|---|
| Not touched | 18 | `alizarin-loader-inline.ts`, `alizarin-loader.ts`, `card-renderer.ts`, `csp-actions.ts`, `filterPills.ts`, `graph-detail.css`, `graph-treegrid.js`, `gtm.js`, `handlebar-utils.ts`, `index.ts`, `jsconfig.json`, `map-ui.ts`, `node-shims.ts`, `pagefind-wasm-fallback.ts`, `pdf-make.ts`, `relations-treegrid.js`, `swiper.ts`, `w3c-treegrid.js` |
| Logic moved out, file is now a shim or page wiring | 10 | `searchContext.ts`, `search.ts`, `managers.ts`, `pagefind.ts`, `map.ts` (now adapter glue for the map element), `asset.ts`, `asset-list.ts`, `graph-detail.ts`, `relations.ts` |
| Changed in place | 2 | `config.ts`, `debug.ts` |
| Moved to `packages/map/src/` and deleted from `assets/` | 9 | `map-config.ts` (`config.ts`), `fbwrapper.ts` (`flatbush-manager.ts`), `markers.ts`, `map-icons.ts` (`icons.ts`), `map-icons-svg-bundle.ts` (`icons-svg-bundle.ts`), `map-controls.ts` (`controls.ts`), `map-arcgis.ts` (`basemaps/arcgis.ts`), `map-tools.ts`, `esri-maplibre-arcgis.d.ts` (`basemaps/`) |
| Removed | 2 | `map_old.ts`, `querystring.ts` |
| New | 11 | 8 modules and 3 generated files (below) |

Across `assets/` (tests excluded), 1,998 lines were removed and 867 added.

### Files that are now shims

The table in core-justification ("What remains in `assets/`") gives line counts for these. In short:

| File | Lines (master → now) | What stays in `assets/` | What moved, and where | Tasks |
|---|---|---|---|---|
| `searchContext.ts` | 445 → 259 | Wiring `window.location`, `sessionStorage` and the brand key into the navigation context; push or replace history; breadcrumbs | URL parsing and building → the Pagefind tool; the navigation context and prev/next → core | 030, 032, 037, 038, 089 |
| `search.ts` | 381 → 241 | Pagefind UI wiring, filter side effects, result markers, saving the context | The search decision → `createSearch().run()` in core; `slugify` off Alizarin | 036, 043, 065, 088 |
| `managers.ts` | 256 → 152 | Interfaces and `getSiteInstance()` | Seven window promise pairs → one `createSiteInstance` registry | 040 |
| `fbwrapper.ts` (now `packages/map/src/search/flatbush-manager.ts`) | 138 → 136 | `FlatbushManager`, same public surface; `#filter-warning` toggle | Index loading and viewport state → `spatial.ts`, `viewport.ts` | 041, 042 |
| `pagefind.ts` | 324 → 262 | Pagefind UI, filter pills, result templates | `window.fetch` `.txt` fallback → `wrapFetchWithTextFallback` in core | 044, 068, 076 |
| `map.ts` | 1007 → 972 | The map page | Polygon clip → `clipToPolygon` in core; paths from the manifest; basemap presets | 015, 018, 042, 060, 065 |
| `asset.ts` | 1630 → 1462 | Detail page render; MAR/MAL prefix routing | Alizarin set-up and loading → `createRecords` in core; relations → Rós Madair package | 015, 018, 030, 045, 048, 061, 085, 090 |
| `asset-list.ts` | 239 → 221 | List page | Record loading → `createRecords` | 015, 046 |
| `graph-detail.ts` | 556 → 537 | Graph page | Record loading → `createRecords`; relations → Rós Madair package | 018, 046, 048 |
| `relations.ts` | 494 → 173 | `loadAndRenderRelations` and the banner and accordion renderers | `fetchRelations`, `createModelResourceSearch`, the store set-up → `createRelations` in `packages/ros-madair`; `window.sparqlStore` removed | 047, 048 |

### Files changed in place

| File | What changed | Why | Task |
|---|---|---|---|
| `config.ts` | Defaults and the Hugo lowercase key map are gone. It reads the one config block and runs the generated normaliser from contracts. Old `data-config` and window routes still read, with a deprecation warning. | Config is validated at build time, so the browser no longer carries a validator (P4: about 11.6 KB gzip saved). Hugo lowercases nested keys, which the old key map only partly handled. | 013, 017 |
| `debug.ts` | `isDebug` also reads `isProduction` from the config block. | Debug mode only worked on the graph page: the flag was set inline there and nowhere else. | 010, 018 |
| `map-config.ts` (now `packages/map/src/config.ts`) | Basemap preset names expand to full basemaps; basemap loaders and overlay types register through extension points. | A site with no map config got a blank map (P15). The extension points are 050's plugin seam (Q5 asks whether to keep it). | 050, 060 |

### Files removed

| File | Why | Task |
|---|---|---|
| `map_old.ts` | Dead: nothing imported it. | 010 |
| `querystring.ts` | Dead, and it had a syntax error. | 010 |
| `slugify.ts`, `asset-geometry.ts`, `polygon-filter.ts` | Temporary homes on `next` only, now moved into core. | 036, 085, 088 |

### New files in `assets/`

| File | What it is | Task |
|---|---|---|
| `config-block.ts` | Reads the page's one JSON config block. | 017 |
| `manifest.ts` | Reads paths from the build manifest, once per page, with fallbacks to the old fixed paths. | 015, 064, 068 |
| `ids.ts` | Loads `ids.json` (hash to id and slug). To be retired (see section 6). | 030 |
| `markers.ts` (now `packages/map/src/layers/markers.ts`) | Draws map markers from the spatial index, with no fragment fetch per marker. | 065 |
| `result-list.ts` | Loads a result card only when it scrolls into view. | 076 |
| `asset-config.ts` | The asset page's config reads, pulled out so they can be tested. | 061 |
| `asset-url.ts` | Keeps the search params when the asset page rewrites its URL. | 090 |
| `card-store.ts` | `cards`: the page's card store (`createCardStore` over the manifest), shared through the site instance. Replaced `pagefind-fragment.ts`. | 187 |
| `generated/brand.ts`, `generated/config-runtime.js`, `generated/basemap-presets.js` | Generated from contracts, so the browser bundles do not import Node-only code. | 015, 017, 060 |

### Layouts, styles and Hugo config

| File | Change | Task |
|---|---|---|
| `layouts/partials/<slug>/config.html` (new) | Emits the one config block; also reads Quartz's camelCase `nodeConfig`. | 017, 069 |
| `layouts/partials/<slug>/map.html`, `asset.html`, `asset-list.html`, `graph-detail.html` | Duplicate id and the mobile zoom attribute fixed; config block instead of inline params. | 010, 017, 076 |
| `layouts/partials/<slug>/component-templates.html` (new) | Turns a site's component files into page templates. | 077 |
| `static/templates/*.html` (4 new), `static/css/map.css` | Default Handlebars templates that work with no theme; the map cover hides on unthemed sites. | 081, `e8e2926` |
| `hugo.toml` | Mounts for the core, contracts and Rós Madair packages. | 035, 048 |

## 3. Builder

The builder arrived in task 005 with its history. At that point `etl.ts` was 705 lines and `reindex.ts` 652. `processAsset` alone was 330 lines. Every later change (spreadsheet input, descriptors, image handling) would have had to edit the middle of one of those functions. Now `etl.ts` is 111 lines and `reindex.ts` 41.

Of the 25 source files at 005: 12 are untouched, 2 were split up (`etl.ts`, `reindex.ts`), and 11 were changed in place for named fixes or features. There are 26 new files: 22 are the split-out pieces and their small runners, and 4 are new features.

### `etl.ts`: per-record stages (119) and the source and runner (120)

| Old function or step (`etl.ts` before 119) | New home | What changed |
|---|---|---|
| `processAsset` soft-delete check (`:96-108`) | `stages/soft-delete.ts` | Moved. The "warned once" flag is on the context, not a module variable. |
| `processAsset` file-list URLs and variants (`:110-212`), thumbnail (`:242-256`) | `stages/file-urls.ts` (`fileUrls`, `thumbnailUrl`) | Moved. Thumbnail folded in. |
| `setTileDataForNode` | `stages/file-urls.ts` | Moved with its stage. |
| Descriptor recompute (`:219-225`), `applyDescriptors` | `stages/descriptors.ts` | Moved. The bug in it was fixed earlier by 075. |
| `forJson`, `forDisplayJson`, `getMeta` (`:227-238`) | `stages/meta.ts` (`loadMeta`, `attachMeta`) | Moved. Tracing spans kept, so `--summary` timings mean the same. |
| Related-resource cache (`:275-358`) | `stages/related-cache.ts` | Moved. |
| Register slugs (`:362-381`) | `stages/registries.ts` | Moved. |
| Version-suffix workaround (`:386-404`), `VERSION_SUFFIX_RE` | `stages/version-suffix.ts` | Moved. |
| Write `business_data/<slug>.json` (`:406-408`) | `stages/write-record.ts` | Moved. |
| `processAsset` itself | `stages/index.ts` (`recordStages`, `runStages`) and `processRecord` in `run-records.ts` | Now an ordered list of stages. |
| Counters `warned`, `descriptorFailures`, `versionStripped` | Warning counts in `run-records.ts` | Same end-of-run log lines, same text. |
| `ensureAssetFunctionsInitialized`, loading through `assetFunctions.getAllFrom` | `sources/arches-export.ts` (`ArchesExportSource`, `openArchesExport`) | Moved behind the `Source` interface. |
| `buildPreindex` batch loop | `run-records.ts` (`runRecords`) | Moved. The full-batch and last-batch blocks were copies of each other; they are now one `runBatch`. Batches of 10 and `release()` after each batch kept. |
| `JsonArrayWriter` | `run-records.ts` (re-exported from `etl.ts`) | Moved. Keeps 067's temp-file write and 074's abort fix. |
| `PUBLIC_FOLDER`, cwd-relative `prebuild/` paths | Output folders passed in; `PREBUILD_DIR` in `sources/arches-export.ts` | Removed from the runner. |
| `buildPreindex`, `buildOnePreindex`, `etl`, `log`, `progress` | `etl.ts` | Stay, as thin wrappers. `buildPreindex` stays because a test imports it (accepted in 120). |

### `reindex.ts`: emitters (121, 122)

| Old step (`reindex()` before 121) | New home | What changed |
|---|---|---|
| 1. `buildPagefind`, `getLocations` | `packages/pagefind/src/indexer/emitter.ts` (`pagefindEmitter`), calling `indexer/pagefind.ts` and `packages/map/src/indexer/locations.ts` | Wrapped as an emitter. It hands the catalogue hashes to the next emitter through `ctx.shared`. |
| 2. `loadGraphsFromDefinitions`, `buildGraphMetadata`; 3. `processGraphs`; 4. `_all.json` | `emitters/graphs.ts` | Moved unchanged. |
| 2b. `generateFilterLabels` | `emitters/filter-labels.ts` | Moved. Now runs after the graphs instead of before; the output is the same. |
| 3b. `compilePagePlans` | `emitters/page-plans.ts` | Wrapped. |
| 5. `copyReferenceData` | `emitters/reference-data.ts` | Moved unchanged. |
| 6. `generateResourceIndexes` | `emitters/resource-indexes.ts` | Moved unchanged. |
| 7. `FOR_ARCHES` branch: `generateArchesBusinessData`, `checkMissingBranches` | `emitters/arches-business-data.ts`, chosen by `archesEmitters()` | The mode picks a list of emitters instead of branching inside `reindex`. |
| 7. normal branch: `generateFlatGeoBuf`, `buildFlatbush` | `packages/map/src/indexer/spatial.ts` (`spatialEmitter`), with `flatbush.ts` beside it | Moved. Written at step 1 now, because it needs the hashes from Pagefind. Same files, same bytes. |
| 7. `catalogueHashes`, `writeIds`; `checkIdentities` | `packages/pagefind/src/indexer/emitter.ts` calls `checkIdentities`; `emitters/index.ts` in the builder writes `ids.json` after the Pagefind indexer | Moved. `checkIdentities` still runs before `ids.json` is written. |
| 7b. Card schemas | `emitters/cards.ts` | Moved. |
| 8. Manifest and output check | `reindex.ts` | `buildManifest` takes what the emitters return instead of `hasLocations`/`hasIds` flags. |
| Two extra `assetFunctions.initialize()` calls | Removed | The Pagefind emitter already initialises. |
| (new glue) | `run-emitters.ts`, `emitters/index.ts` (`defaultEmitters`, `archesEmitters`) | Runs the list in order and merges outputs. |

### Evidence that the output did not change

- **Golden snapshots** (029: `packages/builder/tests/golden/`, over the 50-record fixtures, public and private builds). From before 119 to now, the only change to them is commit `da7a985`. That commit *adds* a snapshot of `manifest.outputs` before 121 began, and removes no lines. Every existing snapshot is unchanged through 119-122.
- **Full Quartz index output**, compared by the orchestrator on the 1,798-record Quartz test copy:
  - 121: `ids.json`, `flatbush.json`, `flatbush.bin`, `global-assets.fgb` and the manifest (less `buildId` and `builder`) byte-identical; 3.9 s on `next` against 4.5 s on the branch (noise).
  - 122: the same files plus the whole `definitions` tree identical; 5.0 s on `next` against 4.3 s on the branch.
- **Timing:** 119, golden suite median 3.91 s before, 3.34 s after (busy machine). 120, full Quartz etl: 68.8 s and 63.4 s before, 65.9 s and 45.1 s after. Not slower.
- **119 and 120 (the etl half), checked on real data (orchestrator, 2026-10-21):** the builder from just before 119 (`99691a2`) and the current builder ran `etl` over all 1,798 public Quartz records. After sorting each record's tiles by `tileid`, all 1,799 output files are identical. The raw files differ only in tile order, and that order also changes between two runs of the *same* builder, so it is not caused by 119/120: the builder's tile order is not deterministic (see round 2).

### Builder files changed in place (since 005)

| File | Change | Task |
|---|---|---|
| `metadata-extractor.ts` | Search definition per model; class-style graph names accepted; dynamic filters return values again; empty excerpts fall back to the index template | 027, 066, 075, 079 |
| `locations.ts`, `flatbush.ts` | Dead FGB output dropped and filters kept; `ids.json`; slim FGB option; map category column | 011, 016, 019, 070 |
| `pagefind.ts`, `utils.ts`, `index.ts`, `cli/index.ts` | Manifest and output check; `ids.json`; `etl --site`; precompiled templates | 014, 019, 027, 082, 083 |
| `precompile-templates.ts`, `templates.ts`, `assets.ts` | Precompile with package defaults; graph-name normaliser | 066, 083 |
| `types.ts` | Builder classes implement the contracts interfaces | 016, 019, 070, 118, 119 |

New feature files: `ids.ts` (019), `manifest.ts` (014), `page-plans.ts` (056), `search-definition.ts` (027).

## 4. New packages

| Package | Replaces | Why it exists | Used by | Tasks |
|---|---|---|---|---|
| `packages/contracts` | Nothing directly. Absorbs the config defaults and key map from `assets/config.ts` | One place the builder and the browser agree on: output schemas and a validator, the config schema and normaliser, the brand, basemap presets, and the runtime and builder interfaces | builder, cli, core, components, ui-build, Rós Madair, `assets/` | 002, 003, 012, 013, 033, 060, 118 |
| `packages/core` | Logic from `assets/searchContext.ts`, `search.ts`, `managers.ts`, `fbwrapper.ts`, `pagefind.ts`, `asset.ts` | Headless (no DOM) and tested in Node; shared by every bundle | `assets/` (10 files), bench | 034-050, 088-090 |
| `packages/map` | Spatial index, viewport and polygon filter from `packages/core` | Keeps flatbush, flatgeobuf and Turf out of the search bundle (tested) | `search.ts`, bench (`fbwrapper.ts` moved here and deleted) | 133 |
| `packages/ros-madair` | `assets/relations.ts` data half | Keeps the relations engine out of the map, search, asset and graph-detail bundles (tested); only `relations-entry` includes it | `relations-entry.ts` | 047, 048, 135 |
| `packages/templates` | Nothing yet. A converter from the old Handlebars templates exists | The Markdown page-template format (ADR 0008): parser, planner, scaffold, converter, renderer | builder (page plans, search definitions), cli | 023-026 |
| `packages/components` | Nothing yet on any page | Lit web components and the plain-HTML binding; only the result card so far | ui-build | 022, 077 |
| `packages/ui-build` | Nothing | Bundles the components and a site's overrides, and checks overrides against the card fields | cli `build` | 057, 058, 077 |
| `packages/cli` | Hand-run builder commands and hand-made Hugo set-up | `init`, `build`, `template init/convert` | sites | 028, 080, 082, 083 |
| `packages/fixtures` | Tests that needed client data | 50 invented records covering the awkward cases; no client data in the repo | builder golden tests, bench | 006, 055, 072, 086 |
| `packages/builder` | The separate builder repository | One repository, one version line, and builder and frontend tested together | cli | 005, 119-122 |

Every package must stay extractable into its own repository (031 checks it). Tasks 091-093 (approved, not started) would turn core, Rós Madair, components, ui-build, templates and contracts into plain folders without their own `package.json`, keeping the same import names.

## 5. Fixes and measured gains

Each row is a behaviour change. "Live" means the same bug is on live sites today (`.claude/tasks/LIVE-MAINTENANCE.md`).

| What changed | Before → after | Evidence | Task |
|---|---|---|---|
| Search page no longer loads Alizarin | Search bundle 568,338 B → 89,284 B; no 4.2 MB WASM fetch | verify size table; a test fails if Alizarin returns (P12, P14) | 036 |
| Result cards load only when in view | Quartz "house": 189 → 5 fragment requests; "hotel": 75 → 5 | Quartz test copy, headless Chromium (P7) | 076 |
| Polygon search reads points from the index | Quartz "house" over Queensland: 189 → 5 fragment requests; bench 1,000 → 0 | bench; Quartz test copy (P19) | 088 |
| Map markers drawn from the index | 300 → 0 fragment requests per search (bench) | bench (P7) | 065 |
| Search context parsed once per query string | 3 reads with 300 refs: 0.250 → 0.003 ms; 10 map moves: 1.020 → 0.012 ms; bundles ~340 B smaller | bench (P20) | 038 |
| One site instance instead of seven window promises | Four bundles ~1.1 KB smaller each | verify size table | 040 |
| Manifest fetched once per page | One request per bundle → one per page | network panel (P5) | 064 |
| Config validated at build time | ~11.6 KB gzip validator not shipped; 1.5 KB normaliser instead | verify size table (P4) | 017 |
| Unused 11 MB FGB no longer published | ~11 MB less per site | build output size (P3) | 011 |
| Prev/next on asset pages (**live**, likely Catalina) | Never worked → "Result 2 of 10" with working links | demo site; core tests | 090 |
| Prev/next lost the slug (**live**) | "Bad slug" → matches by stable id | tests | 030 |
| Dynamic filters (Quartz Category) (**live**) | 0 → 1,798 of 1,798 records categorised | Quartz test build | 075 |
| Descriptor recompute (**live**) | Failed for every record → only for records the export left unnamed; 0 of 1,798 Quartz names change | Quartz test build; warning gone | 075, 087 |
| Malformed JSON in a search URL (**live**) | Search broke → that one param is dropped | tests | 032 |
| Filter labels 404 on `/map/` (**live**) | Page-relative URL → manifest path; no request if no labels | network panel (P18) | 068 |
| Config drift: map icons, collapsed nodes, mobile zoom, debug flag (**live**) | Ignored → applied | tests, review | 010 |
| Hugo lowercases config keys | Some keys silently ignored → normalised from the schema | tests | 013, 017 |
| Quartz's `nodeConfig` | Dropped → reaches the config block | Hugo-run test | 069 |
| Two history entries per search; URL had no term | → one entry per search change; map moves replace | Quartz check | 089 |
| Off-screen polygon with no term | Stale records → empty list | tests (Q12) | 042 |
| Asset-page map on non-Quartz sites | No pin → pin from the record's metadata | Quartz and demo checks | 085 |
| Zero-config site map | Blank → OpenFreeMap default | tests (P15) | 060 |
| False "unknown graph" warning on every build | Always printed → only for real misses | tests | 066 |
| Failed etl left an empty `.pi` | Next run failed far from the cause → old file kept | tests | 067 |
| Failed preindex write could hang | Hang → original error rethrown | tests | 074 |
| Built builder CLI would not start (since 027) | Crash → starts; a test runs it | tests | 073 |
| `build --out` ignored for business data; wrong slug prefix | Asset pages 404 → everything under `--out`; `slugPrefix` used | tests | 082 |
| Empty search card | Broken cards → excerpt fallback | tests | 079 |
| Map cover stayed up on unthemed sites | → hides once results show | demo | `e8e2926` (found by 086) |
| `getDocByHash` (dead, broken) | → working fragment loader | bench (P10) | 016, 044 |
| `Set.prototype.intersection` (ES2025) in core | → plain overlap check, works in older browsers | `tsc` build in verify | `ea7bd40` |
| Map category in `flatbush.json` | +0.8 KB gzip on 5,000 points; markers need no record fetch | measured (P17) | 070 |
| Duplicate `initialize()` calls in `reindex` | Removed | golden and Quartz checks | 122 |

**Bundle bytes**, from the first budget (008) to now (`bench/budgets.json`): search 563,286 → 89,862 B; map 1,273,565 → 1,280,300 B (+0.5%); asset 1,686,228 → 1,691,305 B (+0.3%); asset-list 485,801 → 491,964 B (+1.3%); graph-detail 529,651 → 538,740 B (+1.7%). Every increase has a reason in its task file.

**Measured, no regression:** 042 viewport bench (map pan 0.044 → 0.051 ms, region 0.074 → 0.068 ms, all 0.488 → 0.449 ms; within noise). 120 Quartz etl (section 3). 041 and 043 Quartz checks: identical results and requests.

## 6. New code with no caller yet

These are the removal candidates for the tidy pass. "Q" numbers are core-justification's questions.

| Code | Where | Status | Ref |
|---|---|---|---|
| `bounds` and `results` events | `map/src/search/viewport.ts`, `core/src/search.ts`, `create-instance.ts` | Nothing subscribes | Q2, Q3 |
| `use(plugin)` version check | `core/src/create-instance.ts` | No plugin exists yet; `"^1"` skips the check | Q4 |
| `extend` / `extensions` | `core/src/create-instance.ts` | One user (`packages/map/src/config.ts`) | Q5 |
| `pagefindTextSearch` | `core/src/pagefind.ts` | No caller; shape differs from the contract | Q6 |
| `SEARCH_URL_PARAMS` | `pagefind/src/url-params.ts` | Used only by a test | Q7 |
| `CORE_CONTRACTS_VERSION` | `core/src/index.ts` | Used only by a test | none |
| Runtime contract types `TextSearch`, `SpatialIndex`, `Features`, `Records`, `Sync` | `contracts/src/runtime.ts` | Nothing implements them | none |
| Builder contract type `Stage` | `contracts/src/builder.ts` | The stages use a local `RecordStage` (they need the live Alizarin instance, 119) | none |
| Plan renderer `renderPlan` | `templates/src/runtime/render-plan.ts` | Bench only; not adopted (heap per render ~5 KB → 13-15 KB, P16) | 025 |
| Compiled page plans (`page-plans/<graphid>.json`) | builder `emitters/page-plans.ts` | Written and listed in the manifest; no page reads them | 056 |
| Components bundle, result card, `component-templates.html` partial | `packages/components`, `ui-build`, `layouts/` | Built by `build`; no page or package layout loads them (P11) | 022, 077 |
| `ids.json` and `assets/ids.ts` | builder `ids.ts`, `assets/ids.ts` | In use, but the direction (2026-10-21) is to retire them | 019, 030 |
| Slim FGB option | builder `locations.ts` | On by default when joined (P9) | 016, 168 |

Not new code, but with a removal point to set: the FGB-only fallback in `packages/map/src/search/spatial.ts` (Q10).

## 7. Round 2

Nothing on this page optimises a script. That is deliberate. Round 1 moved code into packages and stages and fixed only what was named or measured, so each change can be checked against the old code. Round 2 starts after Stu and Phil have reviewed this map. It will optimise each script on its own, against the benches and the Quartz checks above.
