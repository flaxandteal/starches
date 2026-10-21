# Core justification: `packages/core/src/` against master

This is a per-file account of every change in `packages/core/src/` on `next`, measured against `master` (baseline commit `7303790`, which is also the merge base). Most core code was moved out of `assets/*.ts` and changed in the same task, so a plain diff does not show what changed. Each function is classed as **MOVED** (same behaviour, maybe renamed, typed or given its inputs as arguments), **MOVED+FIXED** (a bug fix or speed change, with the bug or the measurement named), or **NEW** (master had nothing like it). Reasons cite task specs (`.claude/tasks/<id>-*.md`), `NEXT-CHANGES.md` rows (P-numbers and "Merged tasks") and commits. Where no reason was found it says **NO JUSTIFICATION FOUND**. Master line numbers come from `git show master:<file>`. Core line numbers are for the current `next` tree.

## Summary

| Core file | Came from (master) | Change types | What changed | Why |
|---|---|---|---|---|
| `slugify.ts` | Alizarin's `slugify` (`alizarin/js/utils.ts:25-54`), reached through `assets/alizarin-loader.ts` (`search.ts:1-2`) | MOVED | A verbatim copy, so the search page no longer imports Alizarin | 036 (P12/P14: search bundle 568,338 B → 89,284 B, no 4.2 MB WASM fetch); 035 moved it into core |
| `url-params.ts` | `searchContext.ts:34-87` `updateParamsFromURL`, `:409-433` `makeSearchQuery` | MOVED, MOVED+FIXED ×3, NEW | Pure functions that take the query string. Malformed JSON is dropped; filters and bounds are compared by value; `{}` filters do not count as a change | 037 (move), 032 (malformed URL), 089 (history entries), 090 (prev/next broken) |
| `navigation.ts` | `searchContext.ts:236-289` `getNavigation` | MOVED+FIXED | Works on `{id, slug}` pairs: id match first, never a substring match on ids | 030 (stable ids; prev/next slug bug), 037 (move) |
| `search-context.ts` | `searchContext.ts:89-198` (two manager classes), `:435-445` (start-up) | MOVED ×2, MOVED+FIXED ×2, NEW ×2 | One store with storage injected. Parsed once per query string. Reads legacy slug strings. No read-back after a save | 038 (P20: 0.250 → 0.003 ms; 1.020 → 0.012 ms), 030 (legacy values) |
| `create-instance.ts` | `managers.ts:101-254` (seven window promises); `map-config.ts:87-94` (basemap loader array) | MOVED ×2, NEW ×2 | Provider registry plus typed events, extension points and `use(plugin)` | 040 (each of 4 bundles ~1.1 KB smaller), 050 (plugin seam for 051-054) |
| `index.ts` | none | NEW | Barrel of exports, plus `CORE_CONTRACTS_VERSION` | 034 (scaffold proof), then each task that added a module |
| `viewport.ts` | `fbwrapper.ts:14-19, 49-93, 113-127` (state in `FlatbushManager`); `map.ts:480-510` (polygon clip) | MOVED ×2, MOVED+FIXED, NEW | Viewport state and `clipToPolygon` are plain core code. An off-screen polygon gives `[]` instead of stale records. Emits `bounds` | 042 |
| `spatial.ts` | `fbwrapper.ts:21-43, 57-81, 89-111` | MOVED ×4, NEW ×2 | A stateless provider over Flatbush and FGB. Adds `pointOf` and an FGB-only fallback | 041; `pointOf` from 065/070; fallback from 041 review round 1 |
| `search.ts` | `search.ts:255-364` `SearchManager.searchAction` | MOVED ×3, MOVED+FIXED ×4, NEW | Same gate, cache and cap. Polygon filter reads points from the index. Emits `results` | 043; 088 (P19: 189 → 5 fragment requests); ea7bd40 (tsc no-DOM build) |
| `pagefind.ts` | `pagefind.ts:20-56` (window.fetch patch); `search.ts:251-253` `getDocByHash` | MOVED, MOVED+FIXED ×2, NEW ×3 | The `.txt` fallback is a fetch wrapper that wraps only once; `.pagefind` is served as `application/wasm`; a real fragment loader | 044; d26327b (wasm content type); 016 (P10: `getDocByHash` was broken); ea7bd40 |
| `alizarin.ts` | `asset.ts:89-200` (`initializeAlizarin*`, `loadAsset`, `loadMaritimeAsset`, `getAssetMetadata`, `extractCentrePoint`) | MOVED ×4, NEW ×3 | One memoised Alizarin set-up. Paths and datatypes are passed in. Falls back to the record's metadata geometry | 045, 046; 085 (map pin for non-Quartz sites) |

Two cross-cutting facts:
- Since `ea7bd40`, `npm run verify` builds core with `tsc` (`package.json:60`, `npm run build -w packages/core`). Core's lib is ES2022 with no DOM, so this is the check that keeps DOM and newer-ES APIs out of core. It caught three type errors left by 043/044 (see `search.ts` and `pagefind.ts`).
- Not in `packages/core/src/`, but tied to how core reaches the browser: task 048 added the `ros-madair` Hugo mount (`hugo.toml:52-53`). `init`'s `BROWSER_PACKAGES` list (`packages/cli/src/init.ts:77`: `contracts`, `core`, `ros-madair`) must match the mounts in `hugo.toml`, or a scaffolded site cannot resolve the import.

## Per file

### `slugify.ts`
- **MOVED** `slugify` (`slugify.ts:4-21`). Line for line the same as Alizarin's (`alizarin/js/utils.ts:25-54`), including the 20-character cut (`SLUG_LENGTH`). Master's search page took it from `alizarin-loader` (`master:assets/search.ts:1-2`), and that import pulled in Alizarin and its WASM. Reason: 036. The search bundle went from 568,338 B to 89,284 B and no longer fetches the WASM (NEXT-CHANGES P12, P14). 036 checked that alpha.120 (builder) and alpha.130 have the same function. 035 then moved it from `assets/slugify.ts` into core, to prove the Hugo mount works.

### `url-params.ts`
- **MOVED** `parseSearchParams` (`:18-77`) from `updateParamsFromURL` (`master:searchContext.ts:34-87`). It takes the query string as an argument instead of reading `window.location`, and warns through an optional callback. The whitelist regexes are unchanged. Reason: 037 (no DOM in core; the URL params are a public contract, ADR 0004).
- **MOVED+FIXED** malformed JSON (`:5-12`, `:46-47, 56-57, 66-67`). Master called `JSON.parse` bare (`:60, 69, 78`), so a URL like `geoBounds=[1,2` threw and broke search. Now that one param is dropped. Reason: 032. The bug is also live (LIVE-MAINTENANCE.md).
- **MOVED+FIXED** filters and bounds compared by value (`:49, 59`). Master compared a freshly parsed object by identity (`:61, 70`), so the result was always "changed" and every refilter or map move pushed a history entry. Reason: 089. On the Quartz copy, history went 2→4→4→6 before and 2→3→3→4 after, and the URL now carries the term.
- **MOVED+FIXED** empty filters (`:52`). Master's `!!searchParams.searchFilters` (`:64`) treated a stored `{}` as a change, which discarded the stored context, so prev/next never showed. Reason: 090 ("broken for months"; demo now shows "Result 2 of 10").
- **MOVED** `buildSearchUrl` (`:80-97`) from `makeSearchQuery` (`master:searchContext.ts:409-433`). The path is now required (the shim supplies the default) and the origin is a fixed dummy. Output is still `pathname + search`. Reason: 037.
- **NEW** `SEARCH_URL_PARAMS` (`:3`). It is only imported by `packages/core/test/url-params.test.ts:2`. Reason: 037 approach step 1.

### `navigation.ts`
- **MOVED+FIXED** `neighbours` (`:11-29`) from `getNavigation` (`master:searchContext.ts:236-289`). Master matched plain strings (`indexOf`, then a substring either way). Core takes `{id, slug}` pairs: it matches the id first, then the exact slug, then a slug substring, and never a substring of an id. So prev/next survives a rebuild that changes slugs. Reason: 030 (C1/D1 stable ids), then 037 moved it. Loading the context stays in the shim.

### `search-context.ts`
- **MOVED** `createSearchContext` (`:23-79`). It replaces `UrlOnlySearchContextManager` and `SessionStorageSearchContextManager` (`master:searchContext.ts:89-198`) with one object and a `persist` flag. Storage, the storage key and `currentSearch` are injected (no DOM, no brand in core). Restore still needs a search param or `focusResult` in the URL (`:13, 29`; master `:112-115`), and the URL still overrides storage (`:47-48`). Reason: 038.
- **MOVED+FIXED** parse once per query string (`:25, 54-58`). Master re-read and parsed sessionStorage on every getter call ("TODO: stop reloading so much", `master:searchContext.ts:379`). Bench: "3 reads, 300 stored refs" went from 0.250 to 0.003 ms, and "10 map moves" from 1.020 to 0.012 ms. Bundles are about 340 B smaller (P20). `saveContext` clears the cache instead of replacing it, so the next load still merges URL and storage (038 Notes, "Deviation"). Reason: 038.
- **MOVED+FIXED** no read-back after a save (`:60-72`). Master re-read storage after every save, only to log it (`master:searchContext.ts:183-195`). Reason: 038 Background ("debug-only and goes").
- **NEW** legacy slug strings read as `{id: null, slug}` (`:34-37`). Values saved by the previous release still work. Reason: 030 ("reads old slug-only values for one release").
- **NEW** `reset()` (`:74-76`). It is used by the shim (`assets/searchContext.ts:41`) to reset between tests. Reason: 038 Assumed.
- **MOVED** `emptyContext()` (`:15-17`) returns a fresh object. Master spread a shared constant (`{ ...emptyContext }`, `:95, 146`), which shared one `resultIds` array. Nothing found that depended on either form. Reason for the switch: NO JUSTIFICATION FOUND (harmless).

### `create-instance.ts`
- **MOVED** `provide`/`get` (`:16-36`). These replace the seven promise and resolver pairs on `window.__starchesManagers` (`master:managers.ts:101-254`). The first provide wins, as before (resolving a promise twice is a no-op). Shared across bundles under a `Symbol.for` key set in `assets/managers.ts`. Reason: 040 (asset, asset-list, map and search bundles each about 1.1 KB smaller).
- **NEW** `on`/`emit` typed events (`:37-44`). Core emits `bounds` (viewport) and `results` (search). **No code in `assets/` subscribes to either** (the `instance.on(...)` calls in `assets/search.ts:92` and `assets/result-list.ts:34` are the Pagefind instance). Reason: 040 (C5), groundwork for section 6.
- **MOVED** `extend`/`extensions` (`:45-52`). The pattern generalises master's module-level `basemapLoaders` array (`master:map-config.ts:87-94`) to any extension point. Overlay types moved onto it too. Reason: 050 (Quartz and demo maps identical).
- **NEW** `use(plugin)` (`:53-73`). It checks the contracts major version, ignores a second registration at the same version (two bundles on one page), and turns errors into `error` events. Reason: 050 (seam for 051-054 and the paid setups). Open point from 050 review: `requires.contracts` goes through `parseInt`, so `"^1"` skips the check without a warning.

### `index.ts`
- **NEW** barrel of exports. `CORE_CONTRACTS_VERSION` (`:1`) is the scaffold's proof of wiring. Reason: 034. Nothing outside core imports it. `spatial`, `pagefind` and `alizarin` are subpath exports (`packages/core/package.json` `exports`), so pages that don't import them don't bundle Flatbush, FlatGeobuf or Alizarin (041 Why).

### `viewport.ts`
- **MOVED** `createViewport` (`:17-53`). The state used to live in `FlatbushManager` (`master:fbwrapper.ts:14-19`): `filter` (`:89-93`) maps to `setBounds`; `setFiltered(null|false|Set)` (`:113-127`) maps to `clear`/`disable`/`setEmpty`; `getFiltered(true)`'s record cache (`:49-87`) maps to `records`. The `#filter-warning` DOM toggle stays in the shim. Reason: 042 (the search orchestrator needs plain state; this keeps the spatial provider stateless).
- **MOVED+FIXED** `setEmpty` then `records()` returns `[]` (`:36`). On master, a selection polygon off screen set an empty set but kept the bounds, so the map-only path re-read the previous area's records (stale). Reason: 042 Notes ("Behaviour change"; NEXT-CHANGES merged-task 042).
- **NEW** emits `bounds` on `setBounds`/`setEmpty` (`:26`). Nothing listens yet (see `create-instance.ts`). Reason: 042 Goal.
- **MOVED** `clipToPolygon` (`:56-73`) from `updateBounds` (`master:map.ts:480-510`): the same bbox intersection, returning `'empty'` instead of acting on the map. Reason: 042.

### `spatial.ts`
- **MOVED** `loadSpatial` (`:27-45`) from `FlatbushManager.initialize` (`master:fbwrapper.ts:21-43`). URLs and `fetch` are passed in; the URLs come from the manifest since 015. It now checks `response.ok` before parsing (`:35, 38`). Master would have failed on the bad body anyway (and caught it), so the result is still `null` plus a warning. Reason: 041.
- **MOVED** `idsInBounds` (`:52-55`) from `filter` (`master:fbwrapper.ts:89-93`). This is the hash join with Pagefind results. Reason: 041.
- **NEW** `pointOf` (`:57-69`). It builds a hash → `{point, category}` map from the index, lazily, once. Two-column (old) rows give `undefined`. It lets markers (065) and the polygon filter (088) skip fragment fetches. Reason: 065/070 (P7, P17: markers 300 → 0 fragment fetches in the bench), moved by 041.
- **MOVED** `inBounds` (`:71-83`) from the FGB loop in `getFiltered(true)` (`master:fbwrapper.ts:55-81`). It returns raw records plus `hash` (slim FGB, 016). The `data()` closure stays in the shim, because it needs the fragment loader. Null geometry is still skipped, and errors are still warned with the partial list returned. Reason: 041.
- **MOVED** `nearest` (`:85-97`) from `master:fbwrapper.ts:95-111`: the same 0.03° box, regcode filter and `nearestPoint`. Reason: 041.
- **NEW** `createSpatial(null, …)` FGB-only mode (`:48, 53, 60`). When the index fails to load, `nearest` still works (`assets/fbwrapper.ts:46-47`). Reason: 041 review round 1 ("nearest() threw after a failed index load"; commit de25a33).

### `search.ts`
- **MOVED** `run` gate (`:116-118`) from `master:search.ts:279-285`. Master called `setMapCover` directly; core returns `covered` and the shim applies it. 043 Notes record that `setMapCover(false)` now happens after the search instead of before it, listed as deliberate. Reason: 043.
- **MOVED+FIXED** `filtersChanged` (`:62-73`) from `master:search.ts:288-302`. `hasAny` returns a boolean. On master, `hasFilters` could be `undefined` while `hadFilters` was `false`, so a move between no filters and `{}` counted as a change. Reason: 043 Notes ("treats no-filters and empty filters alike (090's rule)").
- **MOVED** `mapOnly` (`:84-96`) from `master:search.ts:304-315`: AND across filters, OR within one. Mapping records with `toResult` is memoised per records array, matching master's cached `__filteredWithMetadata__`. Reason: 043.
- **MOVED+FIXED** filter overlap check (`:92`). Master used `Set.prototype.intersection` (ES2025). It is now `values.some(... includes ...)`. Reason: ea7bd40 (the core `tsc` build failed; it also works in older browsers).
- **MOVED** `textSearch` (`:98-113`) from `master:search.ts:319-334`: the same cache rule, quoting of terms up to 2 characters, and viewport intersection. Reason: 043.
- **MOVED+FIXED** `filterByPolygon` (`:40-60`) from `master:search.ts:337-355`. It takes the point from the index (`pointOf`) and calls `data()` only for a hash the index lacks. Master fetched a fragment for every result before the cap. Reason: 088 (P19). Bench: 1000 → 0 fragment requests. Quartz "house" with a polygon: 189 → 5. 043 moved it into core.
- **MOVED+FIXED** `lastFilters` copy (`:126`). Master's `JSON.parse(JSON.stringify(settings && settings.filters))` (`master:search.ts:359`) throws when `filters` is undefined. Core guards with `settings?.filters &&`. **NO JUSTIFICATION FOUND**: 043's spec and notes do not mention it.
- **NEW** `emit('results', …)` (`:131`). It sends the result hashes, put in the `slug` field as `{id: null, slug: hash}` because the event type is `AssetRef[]` (043 Notes). Nothing listens. Reason: 043 Assumed ("Nothing listens to it yet").
- Stayed in the shim (`assets/search.ts`): register-filter map side effects, `handleResults`/markers, saving the context, `updateSearchParams`.

### `pagefind.ts`
- **MOVED** `wrapFetchWithTextFallback` (`:13-39`) from the import-time `window.fetch` patch (`master:pagefind.ts:20-56`). It is the same rule: a non-ok or `text/html` response for a Pagefind binary is retried as `<url>.txt`, base64. Reason: 044.
- **NEW** wraps only once (`:4, 14, 37`), through a `Symbol.for` marker on the function. On master, each bundle that imported `pagefind.ts` patched `fetch` again. Reason: 044 ("safe to install twice"; two bundles share the map page).
- **MOVED+FIXED** `.pagefind` served as `application/wasm` (`:29-30`). Master always used `application/octet-stream` (`master:pagefind.ts:50`). Pagefind then fell back to a synchronous WASM compile, which Chrome refuses on the main thread for buffers over 4 KB. Reason: commit d26327b (Andrea K., branch `fix/pagefind-content-type`, not a crew task); the reason is in the removed comment, `../refactor-tasks/reviews/044-provider-pagefind.diff:192-199`. 044 carried it into core.
- **MOVED+FIXED** `input` type (`:15`). `RequestInfo` is not in core's no-DOM lib; it is now `Parameters<Fetch>[0]`. Reason: ea7bd40.
- **NEW** `decodeFragment` and `createFragmentLoader` (`:41-70`). One fetch per hash per page, gunzip unless already plain. Master's only card-by-hash path, `getDocByHash` (`master:search.ts:251-253`), called `__pagefind__.loadChunk`, which Pagefind does not export and which loads index chunks, not fragments. So it never worked. Reason: 016 (P10; gotcha in 016 "Graph writes"), moved to core by 044. Used by `assets/pagefind-fragment.ts` (markers' popups, slim FGB cards, the lazy result list).
- **NEW** `pagefindTextSearch` (`:77-82`). **No caller outside core tests**: `assets/search.ts:213` passes the Pagefind instance directly. 044 review: its return shape (`{results}`) does not match the contracts `TextSearch` type (`PagefindHash[]`). Reason: 044 Goal (C5 `TextSearch` seam).

### `alizarin.ts`
- **MOVED** set-up (`:150-170`) from `initializeAlizarin` and `initializeAlizarinConfig` (`master:asset.ts:89-130`). The client paths are passed in (from the manifest since 015, instead of master's hard-coded paths at `:114-122`), and so are the custom datatypes (master hard-coded `tm65centrepoint` at `:91`). The WASM loader stays in the site, so firewalled sites can swap it. Reason: 045 (set-up was copied three times, and the copies differed); 046 moved asset-list and graph-detail onto it.
- **NEW** memoised `init()` (`:174-177`): `initialize` runs once per provider. Reason: 045 Approach step 1.
- **NEW** `getResource` wrapper keeping each record's builder `metadata` (`:146-147, 157-162`). It adds no extra request. Reason: 085.
- **NEW** `geometryFromMetadata`/`withMetadataFallback` (`:29-51`). When a graph has no `location_data`, geometry and location come from the record's metadata, and bad JSON gives `null`. Non-Quartz sites get a map pin; Quartz's route is unchanged (085 orchestrator check). Reason: 085.
- **MOVED** `extractCentrePoint` (`:54-110`), identical to `master:asset.ts:202-264` apart from comments.
- **MOVED** `readGeometry` (`:112-141`) from `getAssetMetadata` (`master:asset.ts:162-200`): the same first-entry centre and last-entry geometry, plus 085's fallback. Its four `console.debug` lines are dropped. Reason: 045 Assumed (core has no `debug()`; they logged on every detail page).
- **MOVED** `load(slug, model?)` (`:178-184`) from `loadAsset`/`loadMaritimeAsset` (`master:asset.ts:132-145`). The MAR/MAL prefix routing stays in `asset.ts`, which passes `model`. Reason: 045.

## What remains in `assets/` (files that import core)

| File | Master → now (lines) | What it is now |
|---|---|---|
| `assets/searchContext.ts` | 445 → 259 | Shim: wires `window.location`/`sessionStorage`/brand key into `createSearchContext`, push vs replace history (089), breadcrumbs, last-viewed helpers |
| `assets/search.ts` | 378 → 241 | Modular UI wiring, register-filter map side effects, `handleResults`/markers, context saving; decision via `createSearch` |
| `assets/managers.ts` | 256 → 152 | Interfaces plus `getSiteInstance()` and `resolve…With`/`get…` over one `createSiteInstance` |
| `assets/fbwrapper.ts` | 138 → 136 | `FlatbushManager` facade over `loadSpatial`/`createViewport`; `data()` closures, `#filter-warning` toggle |
| `assets/pagefind.ts` | 316 → 262 | Modular UI, filter pills, result templates; one `wrapFetchWithTextFallback` call |
| `assets/pagefind-fragment.ts` | new (9) | `loadFragment` = `createFragmentLoader` with the manifest base URL; re-exports `decodeFragment` |
| `assets/map.ts` | 1007 → 972 | Map page; `updateBounds` calls `clipToPolygon` |
| `assets/asset.ts` | 1603 → 1462 | Detail page render; `createRecords` for set-up/load, MAR/MAL routing kept |
| `assets/asset-list.ts` | 239 → 221 | List page; `createRecords` (046) |
| `assets/graph-detail.ts` | 556 → 537 | Graph page; `createRecords` (046) |

`assets/slugify.ts`, `assets/asset-geometry.ts` and `assets/polygon-filter.ts` were temporary homes on `next` (036, 085, 088). All three are now deleted.

## Questions to resolve

1. `search.ts:126`: the `settings?.filters &&` guard fixes a throw master had, but no task records it. Keep it (it is a fix) and note it in 043, or revert to match master?
2. `create-instance.ts:37-44` and the `bounds`/`results` events (`viewport.ts:26`, `search.ts:131`): nothing subscribes. Keep them as groundwork for section 6, or remove them until a listener exists?
3. `search.ts:131`: `results` carries hashes in the `slug` field (`{id: null, slug: hash}`). Keep this shape, or give the event its own type before anything listens?
4. `create-instance.ts:53-73` `use(plugin)`: `parseInt` lets `"^1"` skip the version check silently (050 review). Keep as is, or reject non-integer `requires.contracts`?
5. `create-instance.ts` `extend`/`extensions`: keep the generic mechanism (050), or go back to the plain basemap array until a second extension point has a real user outside `map-config.ts`?
6. `pagefind.ts:77-82` `pagefindTextSearch`: no caller, and its shape does not match the contracts `TextSearch`. Keep it and fix the type, or delete it?
7. `url-params.ts:3` `SEARCH_URL_PARAMS`: used only by a core test. Keep it as the documented public list, or delete it?
8. `search-context.ts:34-37` legacy slug-string reading: 030 said "for one release". Keep it, or set a removal point?
9. `search-context.ts:74-76` `reset()`: exists for the shim's tests. Keep it, or move the storage cases into core tests and drop it (038's suggested alternative)?
10. `spatial.ts:48-60` FGB-only mode for a failed index load: keep it (041 review fix), or let `nearest` fail as on master?
11. `alizarin.ts:146-162` `getResource` wrapper and the metadata fallback (085): there is still no committed test for the wrapper and id keying (085 review finding 2, accepted on browser checks). Keep as is, or add a test?
12. `viewport.ts:36`: an off-screen polygon now gives `[]` instead of stale records (042). Keep? (This is a visible behaviour change from master.)
13. `search.ts` / shim: `setMapCover(false)` now runs after the search instead of before it (043 Notes, called deliberate, no reason given). Keep, or restore master's order?
14. `search-context.ts:15-17` `emptyContext()` as a fresh object instead of a shared spread: no reason recorded, and it looks harmless. Keep?
15. `pagefind.ts:29-30` `application/wasm` comes from commit d26327b, outside the crew task flow. Confirm it is wanted on `next` (and on live, where master still sends `octet-stream`).
