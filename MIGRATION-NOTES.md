# Migrating a site to the `next` line

Site-side changes found by running a copy of Quartz against `next` (2026-10-19, `../test-sites/quartz-next/`). This is the input for section 13 (per-site cut-over). Nothing here has been applied to a real site repo.

1. **Import the `/v3` module path** in the site's Hugo config, and drop the old `github.com/flaxandteal/<slug> v0.x` require from `go.mod`/`go.sum`. For local work against a checkout, use `hugo.work` (now works on `next`, after `81c7128` removed a v0 `retract`). Alternatively, use `HUGO_MODULE_REPLACEMENTS="github.com/flaxandteal/<slug>/v3 -> <absolute path>"`. A relative path resolves against `<site>/themes`.
2. **Delete the site's shadow `assets/config.ts`** (Quartz has one), so the new config reader is used. Move its values into params as `<slug>_config:` (Quartz: `minSearchZoom` 4.75, `minSearchLength` 3, `maxMapPoints` 300, `showGeolocateControl` false, `changeMapLayerOnZoom` false, `timeToShowLoadingMs` 50, `allowSearchContext` true). The new defaults differ: `minSearchZoom` 10, `minSearchLength` 4.
3. **Collapsed nodes:** Quartz's `nodeConfig` isn't read until task 069 lands. Until then, use `<slug>_config.asset.collapsedNodes`.
4. **Themes that override product partials (QLD)** must include the config partial at the top of their `map.html`, `asset.html` and `asset-list.html`: `{{ partial (printf "%s/config.html" site.Data.brand.slug) . }}`. Their js.Build `params` (`blob_base_url`, `search_config`, `node_config`) are no longer read and can go.
5. **Alizarin version comes from the site's `node_modules` first.** Hugo js.Build resolves `alizarin` from the site before the product package, so a site pinned to an old Alizarin silently builds the frontend with it. Install the version `next` uses (2.0.0-alpha.130, with `@alizarin/clm` and `@alizarin/filelist`). Note: `next`'s builder still uses alpha.120 while its frontend uses alpha.130.
6. **Do not precompile templates.** Nothing renders through Handlebars any more (see note 34).
7. **Data:** run `next`'s builder ETL + index (the manifest, `ids.json` and output validation come with it). Quartz's local `prebuild/graphs.json` names "Heritage Place" while the local blob graph files are "Heritage Item"/"Heritage Asset" — the local prebuild is stale against blob storage.
8. **Theme gaps on QLD:** no prev/next, related-resources or search-breadcrumb markup in its asset partial, so those features don't show on Quartz yet.
9. **Move `components` out of `prebuild/prebuild.json`** (task 147). Hugo sites list it as `params.<slug>.components` in the Hugo config; sites without a generator use `<projectFolder>/site.json`. `prebuild.json` now only describes the data build, and `init` no longer adds `components` to it.
10. **Describe each graph under `graphs` in `prebuild/prebuild.json`** (task 146). `graphSettings`, `indexTemplates`, `indexCharacters`, `indexCharactersWarnOnly`, `paths`, top-level `filters`, `thumbnail` and `files`, and `<projectFolder>/search/<model>.yaml`, are no longer read: the build stops and names the key that replaced each. Fields are page-template rules, defined once under `fields` and named by `filters`, `geometry`, `location`, `thumbnail`, `card`, `registries` and `designations`. A field takes the first tile's values unless it says `all`; `then` walks view-model properties, as `dynamic` filters did. See `documentation/docs/howto-define-search.md`.

    | Old | New |
    |---|---|
    | `paths.geometry`, `paths.location` (`a.b.0.c`) | a field (`c`, which reads the first `b` tile) named by `geometry` / `location` |
    | `filters[]` with `graph`, `path`, `type`, `dynamic` | a field per filter, listed in that graph's `filters`; `a.*.b.*.ancestors.0` becomes `b, all, then ancestors.0` |
    | `thumbnail[]` with `graph`, `path`, `identifier` | `thumbnail: { field, identifier }` |
    | `files[]` with `graph` | `graphs.<graph>.files`, without `graph` |
    | `indexTemplates.<graph>`, `indexTemplates._unknown` | `graphs.<graph>.text.index` and `card` (item 20); `_unknown` has no replacement: those graphs index their title |
    | `indexCharacters`, `indexCharactersWarnOnly` | `text.characters`, `text.warnOnly`, set on every graph they applied to, `"*"` included |
    | `graphSettings.<id>.template`, `.slugPrefixes` | `graphs.<graph>.template`, `.slugPrefixes` |
    | `search/<model>.yaml` `index`, `card`, `filters`, `thumbnail`, `geometry`, `location` | `text.index`, `card`, `filters`, `thumbnail`, `geometry`, `location`, each naming fields; `weights` is gone (it was never applied) |
    | `record_and_registry_membership.record_or_registry` read for every graph | `registries`, naming a field |
    | `Category` as the map category | `map.index.category: "Category"` |
    | `paths` defaulting to `.location_data.geometry.geospatial_coordinates` | no default: a graph without `geometry` has no map point |

    Quartz before:

    ```json
    {
      "paths": {
        "geometry": "location_data.geometry.0.geospatial_coordinates",
        "location": "location_data.geometry.0.geospatial_coordinates"
      },
      "filters": [
        { "name": "Category", "graph": "HeritagePlace", "type": "array", "dynamic": true,
          "path": "construction_phases.*.phase_classification.monument_type.*.ancestors.0" }
      ],
      "indexTemplates": { "HeritagePlace": "heritage-asset-index-hb.md", "_unknown": "_unknown-index-hb.md" },
      "thumbnail": [{ "graph": "HeritagePlace", "path": "images" }],
      "files": [{ "graph": "HeritagePlace", "node": ".images", "prefix": "https://…/media",
                  "matchUrlPrefix": "https://lhis-assets.canto.com/",
                  "variants": { "thumbnail": "resize", "preview": "resize/m800" } }],
      "indexCharacters": 2000,
      "indexCharactersWarnOnly": true
    }
    ```

    Quartz after:

    ```json
    {
      "graphs": {
        "*": { "text": { "characters": 2000, "warnOnly": true } },
        "HeritagePlace": {
          "fields": {
            "geometry": "geospatial_coordinates",
            "Category": "monument_type, all, then ancestors.0",
            "images": "images"
          },
          "geometry": "geometry",
          "filters": ["Category"],
          "thumbnail": { "field": "images" },
          "text": { "index": ["…"], "characters": 2000, "warnOnly": true },
          "files": [{ "node": ".images", "prefix": "https://…/media",
                      "matchUrlPrefix": "https://lhis-assets.canto.com/",
                      "variants": { "thumbnail": "resize", "preview": "resize/m800" } }]
        }
      },
      "map": { "index": { "category": "Category" } }
    }
    ```
11. **Delete the config keys nothing reads** (task 148). From site config: `plugins`, `timeToShowLoadingMs`, `configVersion`, `map.center`, `map.zoom` and `map.mobileZoom` (a removed key now shows as an unknown key; the map's start position still comes from the page front matter `center`, `zoom` and `mobileZoom`). From `prebuild/prebuild.json`: `sources[].public` (use `--include-private`). Quartz sets `timeToShowLoadingMs: 50` (item 2): delete it. The partials also stop passing `params` to `js.Build`; themes can drop theirs.
12. **Move `slimFgb` under `map.index`** (tasks 150, 220). A top-level `slimFgb` now stops the build and names `map.index.slimFgb`. `allowMissingIds` stays at the top level. The map indexer's options (`map.index`) and Pagefind's (`search.index`) are checked before anything runs, so an unknown key (`map.index.slim`) stops the build. Both run unless set to `false`. Quartz's

    ```json
    { "slimFgb": true }
    ```

    becomes

    ```json
    { "map": { "index": { "category": "Category", "slimFgb": true } } }
    ```

13. **Switch the geolocate button and the zoom layer on under `map.features`** (task 154). `geolocate` (optional `maxZoom`, default one more than `minSearchZoom`) and `layerOnZoom` replace `showGeolocateControl` and `changeMapLayerOnZoom`. Hugo sites need no change yet: the adapter maps `true` to the feature, drops `false`, and warns once per old key. A plain `site.json` with an old key fails validation and names the new one. The basemap switcher and overlay toggles are now the `basemapSwitcher` and `overlayToggles` features, on by default; a site that sets `map.features` without them loses those controls, so list them to keep them:

    ```yaml
    map:
      features: { draw: {}, basemapSwitcher: {}, overlayToggles: {}, geolocate: {} }
    ```

14. **Place the map element instead of the `.map` div** (task 112). The map is now `<elementPrefix>-map`, defined in the page's components bundle, which must load after the map bundle. A theme that overrides `map.html` replaces its `.map` div with the element partial and calls the components bundle partial at the end of the file. QLD before:

    ```go-html-template
                <div class="map" data-center="{{ .Params.center }}" data-zoom="{{ .Params.zoom }}" {{ if .Params.mobileZoom }}data-mobile-zoom="{{ .Params.mobileZoom }}"{{ end }}></div>
            </div>
        </div>
    </div>
    ```

    after:

    ```go-html-template
                {{ partial (printf "%s/map-element.html" site.Data.brand.slug) . }}
            </div>
        </div>
    </div>
    {{ partial (printf "%s/components-bundle.html" site.Data.brand.slug) . }}
    ```

    The toolbar's label is the new i18n key `<slug>_map_toolbar` ("Map controls"). Map paint values are now the `map.*` design tokens (`--<slug>-map-…`); the old unprefixed `--map-…` properties are no longer read (no theme set them).

    The site must also install `lit` and `@lit/context` (the versions in this repo's `package.json`), because Hugo's `js.Build` resolves them from the site's own `node_modules`: `npm install lit@^3.3.3 @lit/context@^1.1.6`. Without them the map page fails to build with `Could not resolve "@lit/context"`.

15. **`maxMapPoints` no longer cuts the result list** (task 162). It limits only results the spatial index cannot place, each fetched one by one; every placed result is drawn and listed, and the count reads "Showing all N". Sites that relied on the cut to keep the map light now show everything; leave the key as is, or lower it to limit fallback fetches.

16. **Install flatgeobuf 4.6 or later, and flatbush 4.6** (task 155). Hugo's `js.Build` bundles the site's own copies. Since 155 the map calls flatgeobuf's `deserialize(input, { rect })`; an older site copy (Quartz had 4.4.0) takes those arguments positionally and ignores the view, so map search without text lists every record or nothing, with no error. `npm install flatgeobuf@^4.6.1 flatbush@^4.6.2`.

17. **Search result cards on the Hugo route are the `result-card` component** (task 167). `#results` now holds one `<prefix>-result-list`; `result-card-template.html` is no longer read for results. The component's markup is `<article part="card">` with an image, an `h3` link and the excerpt, so CSS keyed to the old classes (`.result-card`, `.card-image`) no longer matches. A site restyles or replaces the card with `components/result-card.html` and `.css` under its project folder. Every page that registers components emits these files as templates before the components bundle, and the card adopts the `.css` inside its shadow root (page CSS does not reach in). For example, a horizontal card:

    ```html
    <article class="card">
      <img data-if="thumbnailUrl" data-field="thumbnailUrl" data-attr="src" alt="">
      <div class="body">
        <h3><a data-field="url" data-attr="href"><span data-field="title"></span></a></h3>
        <div data-markdown="excerpt"></div>
        <ul>
          <li><a class="open-button" data-field="url" data-attr="href">Open</a></li>
          <li><a class="view-button" href="#" data-field="location" data-attr="data-location">View on map</a></li>
        </ul>
      </div>
    </article>
    ```

    ```css
    .card { display: flex; gap: 1rem; }
    img { width: 8rem; object-fit: cover; }
    ul { display: flex; gap: 1rem; list-style: none; padding: 0; }
    ```

    The default card has no "View on map" link; an `a.view-button` with `data-location` in an override flies the map there. A theme that overrides `map.html` must register the components itself, with `{{ .Page.Store.Add (printf "%s-modules" site.Data.brand.slug) (slice "components/result-card" "components/result-list") }}` before calling the components bundle partial.

18. **Wrap the asset page in the provider and use the named areas** (task 114). Page furniture (PDF export, gallery, trail and pager, relations) reads the record from `<elementPrefix>-asset-page`, so a theme that overrides `asset.html` gets none of it until its page is inside that element. Wrap the page in `<elementPrefix>-asset-page`, move the markup into `data-area="header"`, `main`, `aside` and `actions` elements (every id unchanged), register `components/asset-page` with `.Page.Store.Add` and end with the components bundle partial, as the base `asset.html` does. The bottom navigation now sits in `actions`, after the record. Until a theme does this, QLD on `next` shows no furniture from these tasks. Optional: `asset.render: "components"` draws the record from the model's page plan.
19. **The global feature file is slim by default** (task 168). With the map joined on Pagefind (the default while Pagefind runs), each feature in `fgb/global-assets.fgb` now carries only its geometry, `hash`, `regcode`, `filters` and `category`; `url`, `content`, `language` and `meta` are gone, and the map and result cards load them from the record's Pagefind fragment. A site whose own code reads those properties from the FGB sets `slimFgb: false` under `map.index` to keep them. Builds without the join are unchanged. The map page now reads the whole file once instead of by range per viewport, so a site that turned `slimFgb` off downloads the full file on its first map view.
20. **Place the search trail and pager inside the provider** (task 106). Replace `#search-breadcrumbs`, `#top-navigation`, `#position-counter-*` and the bottom `prev-asset-*`/`next-asset-*` markup with `<elementPrefix>-search-trail` and `<elementPrefix>-result-pager` (with `<a slot="back">`, `<a slot="prev">`, `<a slot="next">` carrying your own classes), and register `components/search-trail` and `components/result-pager` with `.Page.Store.Add`. Give a second pager a different `label`. QLD has no such markup today, so add it inside its `asset-page` element.


21. **Replace the Handlebars index templates with field rules** (task 170). `text.template` stops the build and names `text.index` and `card`; the builder no longer reads `prebuild/indexTemplates/`. The search text is `text.index`; the excerpt is the `excerpt` field in `card`. A graph with neither indexes its title and has an empty excerpt (one warning per graph, so `graphs["*"]` no longer needs a template, and `_unknown-index-hb.md` can go). Take the part of the template before `$$$` into `text.index`, and the excerpt after it into the card. A `card` field in `prebuild.json` gives one value list, so write an excerpt that is a table, or mixes fields, as a `### excerpt` key of a search file (item 29). Quartz's `heritage-asset-index-hb.md`, line by line:

    | Template line | Rule |
    |---|---|
    | `ha.system_reference_numbers.uuid.resourceid` | field `id: "resourceid"`, index `"id"` |
    | `street`, `town_or_city`, `postcode` on one line, then `county` | fields `street: "street_value"`, `town: "town_or_city_value"`, `postcode: "postcode_value"`, `county: "county_value"`; index `"{street}, {town}, {postcode}"` and `"{county}"`; each is filled once per address |
    | `ha.record_type` | field `type: "record_type"`, index `"type"` |
    | `title` | no rule: the title is a record property, not a field. Add the field the title comes from if it must be searched by text |
    | `ha.monument_names` | field `names: "monument_name, all"`, index `"names"` |
    | `lot`, `plan` as `{lot}{plan}`, `{lot}/{plan}`, `{lot} {plan}` | fields `lot: "lot"`, `plan: "plan"`; three index strings `"{lot}{plan}"`, `"{lot}/{plan}"`, `"{lot} {plan}"`, each filled once per lot-on-plan tile |
    | descriptions of type Notes or Summary | fields `notes: "description, where description_type is Notes, all"` and `summary: "description, where description_type is Summary, all"`; index `"notes"` and `"summary"`. Quartz's `permissions.json` withholds Notes and Summary descriptions from public builds, so these two entries and `excerpt` give nothing there (see below). `_x000D_` is no longer stripped, so clean it in the data if it matters |
    | `associated_actors` | field `actor: "actor, all"`, index `"actor"` |
    | after `$$$`: the ID, LGA, classification and location table, with a row per associated actor | a `### excerpt` table in a search file, one label and field rule per row, the actor row as `actor, label from role_type` (item 29). It is not a single field: `description, where description_type is Summary` is empty in a public Quartz build (Summary is withheld), and a Description field gives none of the table |

    Quartz after, with the rules above in a search file (item 29) rather than inline:

    ```json
    "HeritagePlace": {
      "search": "pages/heritage_place.search.md",
      "text": { "characters": 2000, "warnOnly": true }
    }
    ```

    Inline, the same search text is `fields` holding each rule in the table under its field name, and `text.index` listing `"id"`, `"{street}, {town}, {postcode}"`, `"{county}"`, `"type"`, `"names"`, `"{lot}{plan}"`, `"{lot}/{plan}"`, `"{lot} {plan}"`, `"notes"`, `"summary"` and `"actor"`.

    The builder runs Alizarin on WASM, which applies tile filters and conditional permissions (task 176). With `ALIZARIN_BACKEND=napi` it prints a warning: NAPI ignores both, so each per-tile lookup returns every tile's values and withheld descriptions reach public search records. On the Quartz data, WASM gives a mean search text of 155 characters (maximum 718) and NAPI gave 281,496 (maximum 3,511,436). When one `text.index` entry alone gives over ten times `text.characters`, the build warns and names the entry.

    The search text of a graph already using `text.index` is unchanged.

22. **Opt in to the map feature list** (task 113). Set `map.featureList: true` (or `map_config: {featureList: true}`) to get `<elementPrefix>-map-features` after the map: the places in view as links with a polite count, plus a "skip the map" link before the map. With the key unset the page is unchanged. A theme that overrides `map.html` adds the list itself: `{{ partial (printf "%s/map-features.html" site.Data.brand.slug) . }}` after its map element, and `{{ .Page.Store.Set "map-feature-list" true }}` before the map element partial so the skip link is placed. QLD gets no list until it does this. Enter on an entry selects it on the map and keeps focus; a second Enter on the same entry follows its link, and a click always does.

23. **Place the image gallery** (task 054). `assets/swiper.ts` is gone. A theme replaces the `.swiper` block of its `image-carousel.html` with `<elementPrefix>-image-gallery` (any extra classes, such as `assetSwiper`, go on the element, and `config`, `show-modal` and `count` replace `data-config`, `data-show-modal` and `data-count`), registers `components/image-gallery` with `.Page.Store.Add`, and calls `components-bundle.html`. The element draws its own pagination and, for `coverflow`, its previous and next buttons; remove those from the theme markup. The home banner places the same element and `assets/index.ts` fills it from the `carousel` params. The `.full-width-content` wrapper is no longer hidden for a record with no images; the element hides itself.

24. **Map settings and map plugins from config** (task 175). `map.options` passes MapLibre map options (`maxZoom`, `maxBounds`, `dragRotate`, `scrollZoom`, `fadeDuration` and the like) over the defaults; the keys the page sets (`container`, `style`, `center`, `zoom`, `bearing`, `pitch`, `bounds`) are ignored with a warning. `map.plugins` lists the site's own map modules under its project folder, which register a feature with `mapRegistry(siteInstance()).extend('map-feature', …)` (`siteInstance` from `@<scope>/core`) and are switched on in `map.features`. A Hugo site needs the project-folder mount from `init`'s snippet (`<projectFolder>` to `assets/<projectFolder>`). A site script that registered a feature on `getSiteInstance()` can move into a plugin unchanged apart from the import.

25. **Place the PDF button inside the provider** (task 052). Replace your `#asset-download` link and `#asset-download-spinner` with `<elementPrefix>-pdf-export` holding your own `<button type="button" class="…">` as its child, inside the `asset-page` element, and register `components/pdf-export` with `.Page.Store.Add`. The element sets `disabled` and `aria-busy` on your button while the PDF is made and shows `busy-label` and `error-label` text (attributes; the base template fills them from `pdf_busy` and `pdf_error`). `assets/asset.ts` no longer handles `#asset-download`, so a theme that keeps the old link has no working button. Sites that use it need `html-to-pdfmake` installed, as before.

26. **A site's own code in `site.ts`** (task 177). If `<projectFolder>/site.ts` exists it is bundled first into every page's components bundle, on the Hugo and the CLI route, and awaited before the components load; an error it throws is emitted as `error` and the page keeps working. It may use `siteInstance()` from `@<scope>/core` and the map registry from `@<scope>/map`. `init` writes a commented example. A site without `site.ts` gets the same bundle as before. A Hugo site needs the project-folder mount from `init`'s snippet. See `howto-customise-from-your-site.md`.

27. **A card store in the build output** (task 186). Every build now writes `cards/cards.json` (or `cards/<n>.json` shards with `search.cards.store: "sharded"`) and lists it as `outputs.cards` in the manifest. Nothing reads it yet and Pagefind `meta` is unchanged, so no site change is needed. Hugo sites that copy the output folder by name should include `cards/`.

28. **Write Quartz's four Handlebars-only asset blocks in the page plan** (task 185). In `<projectFolder>/pages/<model slug>.md`:

    | Handlebars | Page plan |
    |---|---|
    | `{{ lot }}/{{ plan }}` | `- Lot on Plan: "{lot}/{plan}"` |
    | `{{ pointToCoords geospatial_coordinates }}` | `- Coordinates (WGS84): geospatial_coordinates, as coordinates` |
    | `{{{ construction_phase_start_date }}} - {{{ construction_phase_end_date }}}` | `- Period: "{construction_phase_start_date} - {construction_phase_end_date}"` |
    | `[{{ role_type }}] {{ actor }}`, else "Related Person" | `- Related Person: actor, label from role_type` |

    Anything else project-specific is `as <name>` with a `format:<name>` handler in `site.ts` (see `howto-customise-from-your-site.md`). The Handlebars `(feature_shape)` suffix after the coordinates and the "(untitled)" fallback for a person have no equivalent; add a `feature_shape` field or a handler if they are needed.

29. **The map popup is the `map-popup` component** (task 180). `map-dialog-template.html` is no longer read, and `popupTemplate` is gone from the map host. A site restyles or replaces the popup with `<projectFolder>/components/map-popup.html` and `.css`, bound like `result-card.html` (`title`, `excerpt` as `data-markdown`, `url`, `location`, and any field `popupFields` adds), independently of the result card. For example, `<h3 data-field="title"></h3><div data-markdown="excerpt"></div><a data-field="url" data-attr="href">Open</a>`. The popup is a shadow-DOM element, so page CSS no longer reaches its markup; style it with the `.css` file, or with `::part(popup)`, `::part(title)`, `::part(excerpt)` and `::part(link)`. A Hugo theme that overrides `map.html` registers `components/map-popup` with `.Page.Store.Add` next to the result components; a site on the CLI route lists `map-popup` in `components` beside `map`. Remove `map-dialog-template.html` from `<slug>.templates.json` if you list it. `map-dialog.html` (the `<dialog>`) and the offcanvas container are unchanged.

30. **Write a model's search text and card in one search file** (task 189). Instead of `text.index` and `card` in `prebuild.json`, set `graphs.<graph>.search` to a markdown file under the project folder; setting both stops the build. `## Searchable` lists the `text.index` entries as field rules or `{alias}` placeholder strings, and gives the same search text. `## Card` lists `- key: rule` plain values and `### key` markdown values, whose `| label | field rule |` table rows repeat once per tile. Every key lands in the card store. `location` is a reserved card name (the map pin), so Quartz's address goes under `address`. Quartz's `<projectFolder>/pages/heritage_place.search.md`, from `heritage-asset-index-hb.md`:

    ```markdown
    ## Searchable

    - resourceid
    - "{street_value}, {town_or_city_value}, {postcode_value}"
    - "{county_value}"
    - record_type
    - monument_name, all
    - "{lot}{plan}"
    - "{lot}/{plan}"
    - "{lot} {plan}"
    - description, where description_type is Notes, all
    - description, where description_type is Summary, all
    - actor, all

    ## Card

    - id: resourceid
    - lga: county_value, all
    - classification: designation_name_use_type, all
    - address: "{street_value}, {town_or_city_value}", all

    ### excerpt

    | | |
    |---|---|
    | **ID:** | resourceid |
    | **LGA:** | county_value |
    | **Classification:** | designation_name_use_type |
    | **Location:** | "{street_value}, {town_or_city_value}" |
    | **Associated actor:** | actor, label from role_type |
    ```

    On five Quartz records this gives the same search text as the inline `text.index` of item 21. The plain keys say `all` because on Quartz data the first address tile is often empty; the table rows already repeat per tile. Unlike the Handlebars table, a Location row is written when the street is empty but the town is not, and the actor rows are written once rather than once per address. `init` writes a starter `<model slug>.search.md` for each model and says which `search` key to set.

31. **The asset page renders only from page plans; drop your `asset.html` override** (task 181). The Handlebars asset templates (`*-hb.md`), `asset-nodegroup-template.html`, `asset.render` and `asset.useCardRendering` are gone. For each model:
    1. convert its `*-hb.md` with `npx <cliName> template convert <file> --model "<model name>"`, save it as `<projectFolder>/pages/<graph slug>.md` and resolve each `<!-- TODO -->`;
    2. rewrite the four Handlebars-only blocks as in note 28;
    3. remove the theme's `layouts/partials/<projectFolder>/asset.html` override: the base template places `<elementPrefix>-record-tabs`, one tab per `## Section`, and `<elementPrefix>-record-section name="<section-slug>"` places one section on its own;
    4. remove `asset.render` and `use_card_rendering` from the config (either is now an error), and `asset-nodegroup-template.html` from `<slug>.templates.json`.

    A model with no page template shows its title and a notice, and the build warns naming it. The PDF is built from the page plan. Sites need `@lit/task` installed, as the base template registers the PDF button. `asset.collapsedNodes` is no longer read.

32. **Pagefind records carry only `title` and `slug`** (task 188). The card fields, ids, location, thumbnail and geometry now live in the card store only. Search text, filters and sort keys are unchanged. A site script or template that read other `meta` keys from a Pagefind result must read the card (`cards.get(hash)`) instead; `validateOutputs` now rejects fragments with other `meta` keys.

33. **Drop the `map.html`, `asset-list.html` and `map-dialog.html` overrides** (task 190). Delete them from the theme's `layouts/partials/<projectFolder>/`, then:
    1. set `params.<slug>.theme.name` (`qld` for Quartz). The map, asset and asset list partials link `<slug>-theme.css` themselves, so the site's `<head>` needs none of the base partials. `<cli> build` writes the file; a site that runs the builder directly must run it too (Quartz's own `head.html` only added a `banner_contained.css` link to a file that does not exist, and can be deleted);
    2. replace `static/css/cleangov.css` with the theme's own (empty for QLD): it is the base look and restyles every heading on the page;
    3. set `map.searchPartial: search-map.html` so the map page draws QLD's search panel (`search-map.html` is the theme's own partial and is unchanged);
    4. set `map.bottomSheet: true`: the map page then places the `#map-offcanvas` bottom sheet the touch popup needs, which the `map-dialog.html` override used to supply;
    5. move the help text into the site's `i18n/en.yaml` as `<slug>_help_content` (markdown; Quartz's is `## How to Search` and its two paragraphs), set `<slug>_search_prompt` and `<slug>_search_result_actions` to `""`, and copy `<slug>_map_instructions` and `<slug>_filter_reset` if the wording should stay as it was;
    6. in the theme's CSS, give `#map-row` the `padding-block: 64px` and `.search-column` the side padding the Bootstrap classes `py-64` and `px-md-24` used to add, and include `banner.html` and the return link in the theme's own `_default/asset-list.html` if it wants them on that page.

    The popup on a marker now shows its title, text and link (with the override it was empty, as the override never registered `map-popup`).

34. **Remove Handlebars from the site** (task 182). Nothing loads or compiles it now:
    1. in the site's `head.html` (Quartz loads it from a CDN), delete the `handlebars` script lines and any `handlebars-helpers.js` or `precompiled-templates.js` script lines;
    2. delete the `head-pre-helpers.html` override if there is one: the partial and the translations object it set on `window` are gone, and nothing read them;
    3. remove the `precompileTemplates` step from your build scripts (Quartz's `run.sh`) and any `<slug>.templates.json`. The builder's `precompileTemplates` command now stops with a message saying it is retired, and `<cli> build` no longer writes `js/precompiled-templates.js`;
    4. `result-card-template.html` is gone from the package; `filter-list-template.html` stays as plain HTML that the search script fetches from `/templates/`;
    5. `handlebars` and `handlebars-async-helpers-ts` are no longer dependencies. Only `template convert` migrates old `*-hb.md` templates, and it needs no library.

35. **The asset page is styled from the base template** (task 192). The base `asset.html` now links `css/asset.css` (the map height, gallery image sizing and the navigation row; `cleangov.css` loads after it, so a site that keeps `cleangov.css` looks as before) and places the gallery through `partials/<projectFolder>/image-gallery.html`, which links Swiper's stylesheet (`swiper@12` from jsDelivr, as the QLD `image-carousel.html` did) only on a page that places the gallery. When `theme.name` is set it also links a generated `css/asset-theme.css`: the title banner, buttons, spacing and tabs, drawn from the theme's tokens. The theme file is a partial, so the token prefix comes from the brand. A site that replaced `asset.html` and linked its own Swiper stylesheet can drop that link; one that keeps its own gallery markup loses nothing.

36. **Touch targets and the demo banner** (task 194). The base `css/asset.css` now gives `.back-link` and the PDF export button a 24px minimum size, and the new `css/asset-list.css` (linked by the base `asset-list.html`) does the same for the list links, so the axe baseline is empty. A theme that overrides `asset.html` or `asset-list.html` must link these files, or give its own `.govuk-back-link`, secondary buttons and list links a 24px minimum (WCAG 2.5.8). The asset list page's demo banner no longer holds the empty `#swap-link` anchor, which nothing filled there; the asset page's still does.

37. **QLD look through the theme's own overrides** (task 195, supersedes the "drop your override" steps of notes 31 and 33 for QLD). The QLD theme repo puts back three partials under `layouts/partials/<projectFolder>/`, built on the new components, plus one script; the site adds two component templates. The working copies are in `../test-sites/quartz-next/`.
    1. `asset.html`: links `theme-link.html`, `csp-actions.html`, `config.html` and `asset.ts` as the base partial does (not `css/asset.css`, whose gallery image sizing fights QLD's coverflow), registers `components/asset-page`, `record-section`, `image-gallery` and `pdf-export`, and wraps QLD's own markup in `<elementPrefix>-asset-page`: `banner.html`, `asset-banner.html` (its `#asset-title` is filled by the page), the `a.back-link` return link, the QLD Download button inside `<elementPrefix>-pdf-export`, `#demo-warning` with `#swap-link`, `#private-view` holding `#asset` and the legacy record, and `#public-view` holding QLD tabs (Bootstrap `data-bs-toggle="tab"`, with the two `.scroll` buttons QGDS's script expects). Each tab pane holds an `.accordion-group` with QGDS's "Close all" `.accordion-toggle-btn`, and `<elementPrefix>-record-section name="asset-overview|asset-location|asset-further-information">` inside its `.accordion`. The overview pane places `<elementPrefix>-image-gallery config="coverflow" show-modal>` and the Swiper stylesheet; the location pane places `<div id="map" class="asset-map">`; the further-information pane keeps `sketchfab-viewer.html`.
    2. `map.html`: the base partial with QLD's layout classes back: `#map-row` gets `py-64 row`, `#search-column` gets `col-lg-5 col-sm-12 pe-3 px-sm-12 px-md-24 position-relative`, the help, instructions and results go inside `<div id="scrollable-content" class="overflow-auto flex-fill">`, `#help-content` gets `qld-content-body py-32` and `#results` gets `container py-32 d-flex flex-column gap-4`. This replaces step 6 of note 33.
    3. `asset-list.html`: the base partial's stylesheets and scripts (with `css/asset-list.css`), then QLD's `container radius` body: `banner.html`, the return link, `#asset-title`, `#resource-models` and `#asset-overview`.
    4. `static/js/accordion-details.js`, loaded by `asset.html`: mirrors each `<details>` accordion's state onto its summary's `collapsed` class, which QGDS's chevron and "Close all" toggle read.
    5. In the site, `<projectFolder>/components/section.html` (a `data-light-dom` wrapper placing each group with `data-pass`), `nodegroup.html` (a QGDS `accordion-item` drawn as `<details open>`, labels and values from `rows`) and `nodegroup.css` (the summary marker, the label colon). `data-light-dom` makes the section and its groups draw in the page, so QGDS's stylesheet styles them; see `documentation/docs/howto-customise-a-component.md`.

    Every group starts open: the old `collapsedNodes` list has no page-plan equivalent yet.

38. **The selected record's card stays in view** (task 197). "View on map" on a card, a marker click and the map's feature list now select their record through the site instance's `select` event. The card is outlined and keeps its place in the list, scrolled back into view after each map move; a marker click also centres the map on that marker, as the feature list already did. The selection clears when the record leaves the results of a settled map, another record is selected, or its popup closes. Nothing to change; a theme restyles the outline with `<slug>-result-list::part(selected)`.

39. **The minimum file set for a site** (task 198). The Quartz test copy was cut down to the files below. Its clean build matched the full copy byte for byte, apart from the unreferenced static files that were removed and the outputs that change on every run (the Pagefind filter and meta files, and the manifest's `buildId`). The map checks and the screenshots also matched.

    | Keep | Why |
    |---|---|
    | `hugo.yaml` | The module imports: the `/v3` module, the theme, and `hugo-cookies` (the cookies page uses its `consent-list` shortcode). The `static` and `alizarin_bg.wasm` mounts. `security.funcs.getenv` (the QLD theme reads `BLOB_BASE_URL`). |
    | `go.mod`, `go.sum`, and `hugo.work` for local work | Module resolution. |
    | `config/_default/params.yaml` | The site config. |
    | `i18n/en.yaml` | The help text and wording (note 33, step 5). |
    | `content/*.md` | The pages. Front-matter config stays there for now. |
    | `<projectFolder>/pages/*.md`, `<projectFolder>/components/` | Page templates (note 31) and component templates (note 37). |
    | `prebuild/prebuild.json`, `graphs.json`, `permissions.json` | The data build. The builder reads `prebuild/permissions.json` unless `permissionsFile` names another. |
    | `prebuild/graphs/resource_models/*.json`, `prebuild/reference_data/collections/` | The graphs and their collections. |
    | The business data that `sources` and `referenceSources` name | Name the file that ETL runs on as a source. |
    | `static/css/cleangov.css`, `static/img/help/` | The base stylesheet replaced (note 33, step 2), and the FAQ's images. |
    | `package.json` and its lock file | The libraries a site installs, and the wasm mount's source. |

    What the real Quartz repo can drop:
    - `archetypes/`, the empty `layouts/partials/`, `hugo_stats.json` (`writeStats` is off) and `assets/jsconfig.json`.
    - `assets/gtm.js`: the same file ships in the module, and the theme loads it from there.
    - `<slug>.templates.json`, `static/js/precompiled-templates.js` and `static/templates/*.md` (note 34). The page templates replace the `*-hb.md` files.
    - `static/img/tests/`.
    - `prebuild/indexTemplates/` (note 10) and `prebuild/heritage-asset-index-SLIDE.md`.
    - Business data that no source names: `tmp*.json`, `t_tmp*.json`, `*.bak.json`, `t_output_df{3,5,_end,_only_1,_all_certs}.json`, `occupier_b.json`, `owner_b.json`, `persons_merged.json` and `resource_image_tiles.json`.
    - Params that nothing reads: `logotext`, `product`, `phase`, `feedbackurl`, `archesurl`, `ga4gtag`, `cookies`, the whole `feedback:` block (the theme's footer assigns `$feedback` and never uses it) and `footer.contact.showList`.

    What the real site keeps, though a test copy does not need it: `Dockerfile*`, `docker-compose.yml`, `staticwebapp.config.json` (Azure), `.github/` (CI), `.env` (the `BLOB_` settings for its fetch scripts), `utils/` (the blob fetch and data-preparation scripts), `README.md`, `.gitignore`, `.gitmodules`, and the tooling for its own tests (`cypress/`, `cypress.config.js`, `vitest.config.ts`, `tsconfig.json`, `stylelint.config.js`) while its `npm test` runs them.

    Two data traps:
    - **The ETL input must be a source.** Quartz's `prebuild.json` names `buildings_.*.json`, `registries.json` and `aai_merged.json`. Its ETL runs on `t_output_df_all.json`, which no source matched. The test copy adds that file as a source with `slugPrefix: "qld-"`. The `etl` command still takes its input as `--file`; it cannot read it from the config.
    - **Three graph files share one graph id.** `Heritage Place.json`, `Heritage Asset.json` and `Heritage Item.json` are all `076f9381-…`. The builder loads them all, and the last one, named "Heritage Item", wins. The asset pages use `pages/heritage_item.md` because of this, so deleting the "duplicates" blanks them.

40. **One `site.yaml` holds a site's config** (task 199). Runtime settings, theme and tokens, components, build settings and named presets move into `site.yaml` at the site root, checked against `packages/contracts/schemas/site.schema.json`. Front matter keeps the page's words, pictures and routing; `hugo.yaml` keeps Hugo's settings and a Hugo theme's own params. See [Configuration](documentation/docs/configuration.md). Every old location still works and warns once per build with the key's new home, so a site can move a piece at a time.

    To move a site:
    1. Add the mount, so Hugo reads the file as `site.Data.site` (the CLI's `init` prints it): `- source: site.yaml` / `target: data/site.yaml`. A site with its own `data/` folder also needs `- source: data` / `target: data`, because a mount into `data` replaces Hugo's default one.
    2. Move `prebuild/prebuild.json` into `site.yaml` as it is (JSON is valid YAML, or convert it), then `prebuild/graphs.json`'s `models` as `models`, and `prebuild/permissions.json` as `permissions` (or keep it in a file and name it with `permissionsFile`). Delete the JSON files.
    3. Move Hugo `params.<slug>` and `params.<slug>_config` into `site.yaml` with their camelCase names, and the legacy params: `nodeConfig`/`node_config` to `asset`, `default_show_full_asset` to `asset.defaultShowFull` (a boolean), `map_config` to `map`, `search_config` to `search`, `ros_madair` to `relations`. The Hugo build names each one it still finds. Drop `showGeolocateControl` and `changeMapLayerOnZoom` when they are false (the default); when true, list the feature under `map.features`.
    4. Move a page's `center`, `zoom`, `mobileZoom` and its `map_config.basemaps` into a preset under `map.presets.<name>`, and write `map: <name>` in the page's front matter. Its other `map_config` keys (`defaultBasemap`, `overlays`) go in `site.yaml` under `map`: only the map element reads them, so pages without a map ignore them.
    5. A plain site moves `<projectFolder>/site.json` and `<projectFolder>/theme/tokens.json` into `site.yaml` (`theme.tokens`).
    6. A theme that overrides `map.html` and reads `params.<slug>.map` must also read `site.yaml`: take the runtime keys from `partialCached "<slug>/site-config.html" "site-config"`, as the module's `map.html` does. The Quartz test copy's QLD theme needed this one change (`layouts/partials/<slug>/map.html`).

    The test copies moved this way, and their originals are in `test-sites/<site>/removed-199/` with their paths. The demo's build is byte-identical apart from the manifest's `buildId`. The Quartz copy differs only in each page's config block, which normalises to the same config apart from three keys that did nothing (`timeToShowLoadingMs`, unknown; `useCardRendering: false`, retired, which came from the module's own `hugo.toml`; and the two false map switches), and the search map's `center` attribute, now written `[144,-22.5]`. Its map checks and screenshots match.

    **The real Quartz `params.yaml` is fetched from blob storage** (`fetch-site-config.ts` writes `config/_default/params.yaml`, and the file says not to edit it). Its product keys (`<slug>_config`, `<slug>`, `nodeConfig`) now belong in `site.yaml`, which is a site file, not something the fetch writes. Either the blob's `site-config.yaml` drops those keys and the repo gains a `site.yaml`, or the fetch script also writes `site.yaml` from the blob. Until one is done, the fetched params keep working and warn. The QLD theme's params (header, footer, `ga4token`, `favicon`) stay in `params.yaml`.

    Decisions on the Quartz front matter:
    - `map.md`: `center`, `zoom`, `mobileZoom` and `map_config.basemaps` became the `qld-search` preset; `defaultBasemap` and `overlays` went to `site.yaml` `map`. `includeSearch` stays (routing).
    - `asset.md` `carousel.*` stays. Only the QLD theme's own templates read it (`asset.html`, `image-carousel.html`), not the module, and the runtime schema's `carousel` is a different thing (the banner images' folder). Moving it means the theme reading `site.yaml`, which is the theme repo's change.
    - `_index.md` `carousel` and `hero` stay: the banner images are content, and its carousel settings (`hero`, no modal) differ from the asset page's (`coverflow`, modal), so one site-wide key cannot hold both. A carousel preset would.
    - `asset.md`, `test.md` and `lidar.md` `location` stays: nothing reads it.
    - `theme: dark` stays: the QLD theme's banner reads it per page.
    - `faq.md` `promoPanel` stays (content).
    - `ga4token` stays a Hugo param: the theme's head reads it, and it does not change how the site works.

41. **`init` sets up an existing site** (task 201). Create the site first (`hugo new site --format yaml`, or an empty folder), put the Arches exports in `prebuild/`, then run `init`. It now:
    - fills `site.yaml` from `prebuild/` (models, sources with `searchFor`, a guessed `graphs` entry per graph, the public nodegroups, and a home map view) instead of writing the builder's placeholder, and no longer runs the builder's `init` at all;
    - adds the frontend libraries (`maplibre-gl`, `@mapbox/mapbox-gl-draw`, `@esri/maplibre-arcgis`, `swiper`, `html-to-pdfmake`) to the site's `package.json` and runs `npm install` (`--no-install` skips it);
    - adds the mounts to a YAML Hugo config, asking first if the config has keys `hugo new site` did not write (`--yes` answers yes); a TOML or JSON config still gets the printed snippet;
    - links a checkout with `--link <checkout>`, replacing the hand-made `node_modules` links;
    - stops on an Astro site unless `--adapter plain` is given;
    - ends with "What to update" in place of the builder's "Next steps", and no longer suggests `graphs[...].search`, which fails the build next to `text.index` and `card`.

    An existing site is unaffected: an existing `site.yaml`, package versions and a Hugo config that already has the mounts are all kept. New `slugPrefix` values come from the file name (`place-public.json` gives `PLACE_PUBLIC_`), so a site that wants the old short prefixes sets them by hand.

42. **Site config can be a folder, one file per section** (task 200). `site.yaml` still works. To split it, make `<projectFolder>/config/` and move each top-level key into a file named after it, as written (`map:` and all into `map.yaml`). `sources`, `referenceSources`, `models` and `customDatatypes` go together in `prebuild.yaml`, with any other key that never reaches a page and has no file of its own. Each `graphs` entry can go in `graphs/<name>.yaml`, holding the entry itself; the `"*"` entry stays in `graphs.yaml`. Then move `site.yaml` out of the site: a site with both is a build error, as is a key set in two files. See [The config folder](documentation/docs/configuration.md#the-config-folder).
    - **Hugo mount:** add `- source: <projectFolder>/config`, `target: data/siteconfig` to the site's mounts (the `site.yaml` mount can stay; Hugo skips a mount whose source is missing). `init` adds both to a site it sets up. A theme that read `site.Data.site` itself reads `partialCached "<slug>/site-data.html" "site-data"` instead, which flattens the folder into the shape `site.yaml` has.
    - **Search keys move:** top-level `minSearchLength` and `allowSearchContext` become `search.minSearchLength` and `search.allowSearchContext`, and `minSearchZoom` and `maxMapPoints` become `map.minSearchZoom` and `map.maxMapPoints`. The old names keep working: the Node loader warns once for each in `site.yaml`, Hugo warns for each in params, and the page reads them as before. Nothing changes what a key does.
    - `init` now writes the folder instead of `site.yaml`.

43. **The Hugo partials build no JavaScript; `build` writes the page bundles** (task 129). The partials link files that the CLI's `build` writes, so a Hugo site runs `build --out static` before `hugo`, and again after changing its config, components or `site.ts`. That one command writes `<slug>-map.js`, `<slug>-asset.js`, `<slug>-asset-list.js`, `<slug>-graph-detail.js`, their shared `<slug>-chunk-*.js`, `<slug>-csp-actions.js`, `<slug>-pagefind-wasm-fallback.js` and `maplibre-gl.css`.
    - **Gone:** `components-bundle.html` and `relations.html`, and `assets/map.ts` with them. A template that calls either partial fails to build. `csp-actions.html` and `pagefind-wasm-fallback.html` still exist and now link the built files.
    - **A theme that overrides `map.html`, `asset.html` or `asset-list.html`** replaces each `js.Build` block, and the `csp-actions`, `pagefind-wasm-fallback` and `relations` partial calls, with the config block and one call: `{{ partial "<slug>/page-scripts.html" (dict "page" . "type" "map") }}` (type `asset` or `asset-list` on those pages). It replaces `components-bundle.html` with `component-templates.html`, and drops its `.Page.Store.Add "<slug>-modules"` lines, which nothing reads now. It links `{{ "maplibre-gl.css" | relURL }}` in place of the unpkg stylesheet, on the asset page too if its head used to link that for every page. The Quartz test copy's QLD theme needed exactly this, plus dropping the unpkg MapLibre link from its `head.html` (its originals are in `test-sites/quartz-next/removed-129/`). Its draw stylesheet still comes from unpkg; nothing in the module links one.
    - **Each page bundle holds the components its template places**, whatever `components` lists: the map, popup, result list, cards and feature list on the map page, and the asset page's elements on the asset page (the relations element only when `relations` is set). A theme that places a component its page type does not have gets no code for it.
    - **Map plugins come only from site config.** `map.plugins` in a page's front matter (`<slug>.map.plugins`) no longer loads anything: the bundle is built once for every page. Put them in site config (`map.plugins` in `site.yaml` or `<projectFolder>/config/map.yaml`).
    - **Site-provided libraries** (`@mapbox/mapbox-gl-draw`, `@esri/maplibre-arcgis`, `swiper`, `html-to-pdfmake`) are bundled from the site's own `node_modules`, as Hugo's `js.Build` did. `init` installs them; a library the site has not installed is left as an import the browser cannot load.
    - **The site instance is no longer a global.** Code that reached it through `globalThis[Symbol.for('<slug>:instance')]` uses `siteInstance()` from `<npmScope>/core` in `site.ts`, which is bundled with the page.
    - **Production builds lose Hugo's fingerprint and SRI** on these scripts. The chunks have hashed names; the four page entries do not (NEXT-CHANGES P38).
    - `init`'s mounts snippet no longer mounts the package sources or the project folder into `assets/`. A site that has those mounts can keep them: they do nothing now.
    - **Relations need `relations` in site config.** A site that set only the Hugo param `ros_madair` now gets the `<relations>` element but none of its code, because the page bundle is built from site config. Add `relations` to `site.yaml` or `<projectFolder>/config/`.

44. **One built-in theme** (task 208). Only `default` ships; `theme.name: qld`, `fira` and `public-sector` now fail the build with a suggestion. A site that named one keeps its look with its own tokens:
    - set `theme.name: default` (it still turns on the stylesheet link in the map, asset and asset list partials);
    - add the colours as `theme.tokens` (in `site.yaml`, or `<projectFolder>/config/theme.yaml`), as semantic overrides on the default, written as YAML. The QLD values, for example, are the old `packages/tokens/src/qld/semantic.json` converted to YAML; the build checks their contrast as before.

45. **The image gallery brings its own modal; media shortcodes** (task 206).
    - With `show-modal`, `<elementPrefix>-image-gallery` renders its own `<dialog>` and no longer reads `#image-modal`, `#modal-img`, `#modal-video`, `#modal-caption`, `#close-modal`, `#modal-prev`, `#modal-next`, `#download-original-image` or `#download-reduced-image`. A theme that includes its own modal partial for the gallery (QLD's `image-modal.html`, from `baseof.html`) can remove the include; left in, it is never opened. The Quartz test copy removed it.
    - Each slide is now a `button.slide-open` when `show-modal` is set. Theme CSS that sized `.swiper-slide img` still applies; a theme may want to reset the button's border and padding.
    - The `hero` config shows a `button.autoplay-toggle` after the pagination, and starts paused for a visitor who prefers reduced motion. Style or position it in the theme's gallery CSS.
    - New default components `figure`, `image-grid` and `video`, and Hugo shortcodes `figure`, `image-grid`, `video` and `gallery` (see "Add images and video to a page"). The `figure` shortcode replaces Hugo's built-in one on a site that uses the module; its `src`, `alt` and `caption` keep their meaning, but other built-in parameters (`link`, `title`, `width`) are ignored. A site that lists `components` adds the new names to use them.

46. **Page chrome, and the theme stylesheet always linked** (task 204).
    - The map, asset and asset list partials now link `<slug>-theme.css` whether or not `theme.name` is set, once per page. `theme.name: default` is no longer needed as a switch. `asset-theme.css` still needs it.
    - `init` writes a `baseof.html` with the skip link, site header, `<main id="main" tabindex="-1">` and footer, a `single.html` for content pages (breadcrumbs, page header, the text), and links `<slug>-chrome.js`. `build` writes `<slug>-chrome.js` next to the page bundles. An existing site keeps its own `baseof.html`. To adopt the chrome, copy those lines in, or place the `<elementPrefix>-…` elements in its own layout.
    - The header and footer read the new `site` key (`name`, `logo`, `nav`, `footer`). Without it they fall back to Hugo's `title`, `menus.main` and `menus.footer`, then the accessibility page.
    - The components' focus ring now comes from the focus tokens (`focus.ring-width`, `color.focus.outline`, `color.focus.ring`): an outline in the outline colour with a ring around it. A site without the theme stylesheet gets a 2px outline in the text colour.

47. **The base pages drop the GOV.UK look** (task 207).
    - `css/cleangov.css` is gone and no base partial links it. A site that kept its own `static/css/cleangov.css` only to blank the base one (note 33, step 2; Quartz) can delete it unless its own templates link it.
    - The `govuk-*` classes are gone from the base partials. Buttons are `button` and `button button--secondary`; the plain back link is `back-link`. Theme CSS that targeted `.govuk-button` on the base asset or graph pages targets those instead.
    - `asset-theme.css` is now linked by the map, asset, asset list and graph partials whatever the config, not only with `theme.name`. It holds the page look from the tokens; the asset and graph titles take the page header's look.
    - The asset list page places `<elementPrefix>-breadcrumbs` and `<elementPrefix>-page-header` (the page's own title) in a `data-area="content"` column, and the graph page the breadcrumbs. Both are in the chrome bundle that `init`'s `baseof.html` loads; a site with its own base template loads `<slug>-chrome.js` too, or overrides these partials.
    - The base asset page's gallery has `show-modal`, so its images open in the gallery's own modal.
    - `map.css` loses its `govuk-*` rules and the asset title, subtitle and registry rules, which moved into `asset-theme.css`.
48. **A two-row header that holds the map's search** (task 214).
    - `site-header.html` renders the header in two rows: the name or logo and the navigation, then the register heading (the home page's `title`) and the search. Without `site.nav` or `menus.main`, the navigation is a single Home link. `site.search.position` (`start`, `center` or `end`) places the search box in its row.
    - On a page with `includeSearch`, the header holds `#search` and the filters (`map-filters.html`), and `map.html` leaves them out of `#search-column`. `#result-count`, the help and `#results` stay in the column. Element ids are unchanged, so the scripts find them where they are. A site with `map.searchPartial` keeps its partial in the column, and the header has no search. A theme that overrides `map.html` but uses `site-header.html` (none known; QLD has its own header) would show two search boxes.
    - Other pages get a search form in the header that opens the home page with `searchTerm`.
    - `init` scaffolds the home page with `title: Heritage register`; change it to the register's name.
    - The default look: serif type throughout (a system stack, no web font), a near-white page (`#f7f9f8`), white result cards with a 12px radius, a larger asset title, and no white frame round the map (in `asset-theme.css`; `map.css` keeps its border for themes that link only it).
49. **A `Registry` graph is optional** (task 215). The builder loads it only when the site's graphs include one named `Registry`. A site that sets `registries` without one gets an error naming the setting.
50. **Import packages only through their doors** (task 223). Every package under `packages/` now has a `package.json` whose `exports` lists the paths you may import; anything else fails to resolve. If your site code (`<projectFolder>/site.ts`, map plugins) imports a file inside a package, import the door instead:
    | Was | Now |
    |---|---|
    | `@<scope>/contracts/brand`, `/basemap-presets.js`, `/validate-config.js`, `/normalise-config` | `@<scope>/contracts` (`brand` also from `/runtime`) |
    | `@<scope>/contracts/site-file` | `@<scope>/contracts/node` |
    | `@<scope>/components/context.js`, `/define.js`, `/styles.js`, `/reduced-motion.js` | `@<scope>/components` |
    | `@<scope>/components/<element>.js` | `@<scope>/components/<element>` (one door per element) |
    | `@<scope>/map/markers.js`, `/marker-image.js`, `/draw.js`, `/basemaps/arcgis.js` | `@<scope>/map/markers`, `/marker-image`, `/draw`, `/arcgis` |
    | `@<scope>/map/flatbush-manager.js`, `/map-controller.js` (types) | `@<scope>/map` |
    | `@<scope>/pagefind/pagefind` | `@<scope>/pagefind` |
    | `@<scope>/templates/runtime/render-plan.js`, `/ast.js` | `@<scope>/templates/runtime`, `@<scope>/templates` |

    Site code now resolves the packages from the site's own `node_modules`: `init` adds them to its `package.json` (with `--link`, it links them from the checkout as before). A site with `map.index: false` gets no map package and no MapLibre.
51. **The search/map page code is in packages** (task 225). `assets/` no longer has `search.ts`, `searchContext.ts`, `pagefind.ts`, `filterPills.ts`, `map-ui.ts`, `map-glue.ts`, `map-page.ts`, `config.ts`, `config-block.ts`, `managers.ts`, `manifest.ts`, `debug.ts`, `card-store.ts`, `csp-actions.ts` or `pagefind-wasm-fallback.ts`. The built file names (`<slug>-map.js`, `<slug>-csp-actions.js`, `<slug>-pagefind-wasm-fallback.js`) and the partials that link them are unchanged.
    - **A theme partial that still runs `js.Build` on one of these files fails to build**: `resources.Get` finds nothing. The QLD theme repo's `partials/<projectFolder>/map.html` still builds `map.ts` and `search.ts`; replace that block with the page-scripts call from note 33 (`{{ partial "<slug>/page-scripts.html" (dict "page" . "type" "map") }}`), as the Quartz test copy's theme already does. Its `page.html` and `asset-list.html` still find `asset.ts` and `asset-list.ts`, but a page built that way no longer reads its config: the page bundles now start the config reader themselves. Switch them to page-scripts too (`type` `asset`, `asset-list`). Its `index.html` builds `index.ts`, which stays.
    - **A site shadowing one of these files in its own `assets/`** (Quartz's old `config.ts`, note 2) is no longer read: the CLI builds the pages from the packages. Put site code in `<projectFolder>/site.ts` (note 26).
    - **Site code importing the page modules** uses the doors: `@<scope>/core/page` (config, manifest, `getSiteInstance`, `getConfig`, debug log), `@<scope>/pagefind/page` (search URL state, last viewed, `cards`). `resolveConfigurationWith` is still exported from `@<scope>/core/page`.
    - **A map site installs `@<scope>/search`** beside `map` and `pagefind`; `init` adds it, unless `map.index` is false.
52. **The record page is `@<scope>/record`, and its map is switched on by the page template** (task 226). `assets/` no longer has `asset.ts`, `asset-config.ts`, `asset-url.ts`, `alizarin-loader.ts`, `alizarin-loader-inline.ts` or `w3c-treegrid.js`. The built `<slug>-asset.js` and the partial that links it keep their names.
    - **The record map shows only where the graph's page template sets `map: true`.** Before, every record with a location had one, in the public view and the full view (`?full=true`) alike; both now follow the template. `init` writes `map: true` for models with a geometry node; add it by hand to existing templates (`pages/<graph slug>.md`). Its style, zoom and pitch were fixed (OpenFreeMap bright, 16, 20) and are now `map.record` in site config, with those defaults.
    - **`asset.html` places `<elementPrefix>-record-map id="map">` where `<div id="map">` was.** A theme override must do the same. The QLD theme repo's `partials/<projectFolder>/asset.html` has `<div id="map" class="asset-map">` in its Location section; make it `{{ printf "<%s-record-map id=\"map\" class=\"asset-map\"></%s-record-map>" $prefix $prefix | safeHTML }}`. The element sizes its map to itself, so the theme's `#map` rules still apply. The Quartz test copy's theme already has this.
    - **The QLD theme repo's `partials/page.html` runs `js.Build` on `asset.ts`**, on every content page. The file is gone, so Hugo fails ("no Resource provided in transformation"). Delete that block: content pages need no record code. The Quartz test copy's theme already has this. Its `asset-list.html` still builds `asset-list.ts`, which moves next.
    - **Prev/next and the search-aware back links need Pagefind installed.** The record page reads them from what the Pagefind package provides; a site without it keeps the back links as the template wrote them.
    - **The page template's HTML pass-through never carried components.** The page sanitises it with DOMPurify, which removes custom elements; the reference page claimed otherwise. Use `map: true` for the record map.
    - **The inline-WASM Alizarin loader can no longer be swapped in.** Sites did it by mounting `alizarin-loader-inline.ts` over `assets/alizarin-loader.ts`, but the CLI's page build does not read Hugo mounts, so that stopped working before this change. The file is deleted (task 244); a way to pick an inline loader from config would be a new task.
    - **Sites install `@<scope>/record`**; `init` adds it.
53. **`<relations-treegrid>` is back, kept for compatibility** (task 229). It was deleted in task 221. It has the same unprefixed tag, the same `data` property (`{ outgoing, incoming, resolveModelName }`) and the same `aria-label` attribute as before. It has never fired events, and still fires none. Import it from `@<scope>/components/relations-treegrid`. It is now a thin wrapper around the new treegrid element, `<slug>-treegrid` (`@<scope>/components/treegrid`): use that one for new work. The visible change is the styling, which now comes from design tokens, not fixed colours. Enter on a link inside the grid now follows the link; the old grid swallowed the key.
54. **Site config is grouped by feature** (task 220). A feature's settings are now in one place, whether they reach the page or not. The earlier layout is not read: each old key stops the build, naming it.

    | Was | Now |
    |---|---|
    | `search.minSearchZoom` (and a v2 top-level or `<slug>_config` `minSearchZoom`) | `map.minSearchZoom` |
    | `presets.map.<name>` (`presets.yaml`) | `map.presets.<name>` (`map.yaml`) |
    | `indexes.map` (`join`, `category`, `slimFgb`); `indexes.map: false` | `map.index`; `map.index: false` |
    | `indexes.pagefind`; `indexes.pagefind: false` | `search.index`; `search.index: false` |
    | `indexes.cards` (`store`, `shardSize`); in the first version of 220 it stayed under `indexes` | `search.cards` (`search.yaml`); `indexes.cards` stops the build, naming `search.cards` |
    | `indexes.<own>` (`use: ./x.js`) | unchanged; `indexes.yaml` only when a site has one |
    | `data.yaml` | `prebuild.yaml`, the same keys |
    | `tokens` (`tokens.yaml`, or v2's `<projectFolder>/theme/tokens.json`) | `theme.tokens` (`theme.yaml`), written as YAML |
    | `components: []` for all | `components: "*"`; a list still ships only those, so `[]` ships none |

    - **The map join defaults to `pagefind`** while Pagefind runs, so a site no longer needs `join: pagefind` for its map points to find their cards (review M1). Delete it. `join: record` while Pagefind runs stops the build; with `search.index: false` the map keys on records as before.
    - `map.presets`, `map.index`, `search.index` and `theme.tokens` never reach the page: the loader and the Hugo partial `site-config.html` strip them.
    - The v2 Hugo params keep their mappings: `params.<slug>_config.minSearchZoom` now lands in `map.minSearchZoom`.
    - **The QLD theme needs no change for this:** it reads none of these keys.
55. **Built files have hashed names and `integrity`** (task 209). `build` now names every file a page links with a hash of its content: `<slug>-map-<hash>.js` and the other page bundles, `<slug>-chrome-<hash>.js`, `<slug>-components-<hash>.js`, `<slug>-csp-actions-<hash>.js`, `<slug>-pagefind-wasm-fallback-<hash>.js`, `<slug>-theme-<hash>.css` and `maplibre-gl-<hash>.css`. It writes `<slug>-files.json` beside them, mapping each name (`map`, `chrome`, `components`, `theme`, `maplibre-gl`…) to its file and its `sha384` integrity. The unhashed names are no longer written, so anything linking one by name gets a 404, or the stale copy an older build left.
    - **Hugo sites run `build --out static` before `hugo`**, as before; now Hugo stops if `static/<slug>-files.json` is missing, or lacks a file a partial links, saying to run `build`. The base partials link every file through the new `built-file.html` partial, with `integrity` and `crossorigin="anonymous"`. `asset-theme.css` is fingerprinted by Hugo and gets `integrity` too.
    - **A theme or site template that links a built file by name** links it through the helper instead:

      ```go-html-template
      {{ with partial "<slug>/built-file.html" "maplibre-gl" }}<link rel="stylesheet" href="{{ .url }}" integrity="{{ .integrity }}" crossorigin="anonymous">{{ end }}
      ```

      Use `<script type="module" src="{{ .url }}" …></script>` for `chrome`, `components` or a page type, and a classic `<script src>` for `csp-actions` and `pagefind-wasm-fallback`.
    - **The QLD theme repo needs this in three partials:** `partials/<projectFolder>/map.html`, `asset.html` and `asset-list.html` each link `{{ "maplibre-gl.css" | relURL }}`; replace that `<link>` with the helper call above. It links no other built file by name (its `css/theme.css` is its own), so nothing else changes. The Quartz test copy's theme was checked with exactly this change. A site `baseof.html` written by an older `init` links `{{ "<slug>-chrome.js" | relURL }}`; replace it with `{{ with partial "<slug>/built-file.html" "chrome" }}<script type="module" src="{{ .url }}" integrity="{{ .integrity }}" crossorigin="anonymous"></script>{{ end }}`.
    - **Plain sites with hard-coded tags** (`<script type="module" src="<slug>-components.js">`, `<link href="<slug>-theme.css">`) replace them with a marked place in each page under the `--out` folder, `<!-- <slug> theme components --><!-- /<slug> -->`, naming the files in the order to link them. `build` fills it with the tags and their `integrity` each time it runs. A site that writes its pages some other way reads `<slug>-files.json`.
    - **Caching:** a long, immutable cache is now safe on every built file. Keep the HTML and `<slug>-files.json` on a short one. `build` deletes no old files, so pages cached from before a deploy keep working.
56. **The asset list and graph pages are in `@<scope>/record`, and the full view and graph page use the treegrid element** (task 231). `assets/` no longer has `asset-list.ts`, `graph-detail.ts`, `graph-detail.css`, `card-renderer.ts`, `graph-treegrid.js`, `relations-entry.ts` or `generated/`. The page names `asset-list` and `graph-detail` in `<slug>-files.json` (note 55) and the partials that link them are unchanged. What is left in `assets/` is for Hugo: `index.ts` (with `modules.d.ts`) and `gtm.js`.
    - **The QLD theme repo's `partials/<projectFolder>/asset-list.html` runs `js.Build` on `asset-list.ts`.** The file is gone, so Hugo fails. Replace that block with `{{ partial "<slug>/page-scripts.html" (dict "page" . "type" "asset-list") }}`, as note 51 says. Its `index.html` (`index.ts`) and `head.html` (`gtm.js`) need no change.
    - **`graph-detail.css` is now the partial `<projectFolder>/graph-detail.css`**, read the way `asset-theme.css` is. A theme that shadowed `assets/graph-detail.css` overrides that partial instead.
    - **`/css/w3c-treegrid.css` is gone.** Only the old full view loaded it. The full view's "Show all nodes" and "Expand all nodes" buttons and the Raw dialog are styled from `css/asset.css` (same ids as before); the tree itself is `<slug>-treegrid`, styled from design tokens.
    - **`assets/generated/brand.ts` and `assets/generated/config-runtime.js` are gone**, with `npm run gen:config-runtime`. Nothing read them after this task. Hugo-built scripts import `brand` from `@<scope>/contracts` (Hugo mounts the package), as `index.ts` does.
    - **The full view shows the same rows, with these differences:** values are drawn as sanitised markdown (the old grid put `marked`'s output in unsanitised); the Raw button is a plain button rather than a link-styled one; each item of a list value is its own paragraph; the old `?cell=` focus mode is gone (note 53). Opening the Raw dialog no longer re-reads `window.alizarinAsset`; it reads the record the page loaded.
    - **The asset list builds without the search package.** A site with only `@<scope>/record` gets the record, asset list and graph pages. With search installed the asset list still loads the search manager, as before. Without it, `page-scripts.html` links no Pagefind fallback script for the asset list.
    - **Sites can place the treegrids in their own templates** by listing `treegrid` or `relations-treegrid` in `components`.
57. **Record and media components in feature folders** (task 236). The element doors (`@<scope>/components/asset-page`, `image-gallery`, …) and everything exported from `@<scope>/components` are unchanged.
    - **Gallery images no longer set `cursor: pointer` inline.** The element renders into the page, so it has no stylesheet of its own, and components set no `style=`. The base `css/asset.css` now has `cursor: pointer` on `.swiper-slide img`, so a site that links it keeps the pointer. A theme that does not link it (QLD, see note 35) adds `.swiper-slide img { cursor: pointer; }` to its gallery CSS; until then its gallery images show the default cursor.
    - **Importing the PDF export no longer defines `<elementPrefix>-field`.** `pdf-document` took `formatValues` from the field element's module, which defined the element as it loaded. A page that places `<elementPrefix>-field` registers `components/field` itself, as it does for any element.
58. **Search runs on Pagefind 1.5's core API, with search components and a search store** (task 240).
    - **Builder:** Pagefind is the fork's `v1.5.2-catalogue.1` release. Re-run `index` with the new builder: the 1.5 front end needs a 1.5 index. Record hashes are unchanged (the builder's golden tests). **The release has no macOS binaries yet** (GitHub runner capacity): installing the builder on a Mac fails until the release run is re-run.
    - **The modular UI is gone.** `@pagefind/modular-ui`, its `.pagefind-modular-*` classes, the filter pills and the link to `pagefind/pagefind-modular-ui.css` are removed. Pagefind still writes that stylesheet into `/pagefind/`, so an old link does not 404, but nothing uses it.
    - **The map page places three components:**
      - `#search` holds `<elementPrefix>-search-input`. A theme's own `<input id="search">` is still bound (the modular UI did the same), so `search.useCustomInput` is gone: see note 59.
      - `#result-count` holds `<elementPrefix>-result-count search`.
      - `map-filters.html` puts `<elementPrefix>-search-filters labels="…"` in `#filterContent`. Its labels come from `filter_labels` and `search.filterLabels`, translated by `<slug>_filter_label_<name>`.
    - **No longer read:**
      - `#filter-tabs-container` and `#tag-content`;
      - the `filter-tab-template` and `filter-content-template` templates;
      - `#<slug>-filter-labels` and `#<slug>-filter-i18n`;
      - `static/templates/filter-list-template.html`.
    - **Active filter chips** are inside the filters component now; a theme's `.tag-list.tag-dark.my-0` list is no longer filled.
    - **Styling:** all three render in shadow DOM. Style them through their parts:
      - search input: `form`, `input`, `clear`;
      - filters: `names`, `name`, `group`, `value`, `active`, `chip`, `remove`;
      - count: `count`, `loading`.
    - **Map glue and plugins:** search state is in `searchStore` (`@<scope>/pagefind/store`), on nanostores. Read it with `subscribe` or `listen`, and write the term or filters with `searchStore.term.set` and `setFilter`. The `searchManager` service now offers `retriggerSearch()` in place of `getPagefindInstance().retriggerSearch()`.
    - **Pagefind runs on the page's thread** (`noWorker`): Pagefind 1.5 would search in a worker, which the `.txt` fetch fallback cannot reach. No CSP change is needed.
    - **The QLD theme repo needs these changes.** Tried on the Quartz scratch copy, where the map e2e passes 8/8:
      - In `partials/search-map.html`:
        - put `<elementPrefix>-result-count search` in place of the `<span>` inside `#result-count`;
        - put `<elementPrefix>-search-filters labels="{{ $labels | jsonify | htmlEscape }}"` in place of everything inside `#filterContent` (the two templates, `#filter-tabs-container` and `#tag-content`), with `$labels` worked out as in `map-filters.html`;
        - delete `ul#active-filters`.
      - In `partials/<slug>/map.html`, `partials/<slug>/asset-list.html` and `partials/head.html`, drop the `pagefind/pagefind-modular-ui.css` link.
      - Its `#search` input and `#search-clear` button keep working as they are.
59. **Delete `search.useCustomInput`** (tasks 240, 241). A theme's own `<input id="search">` is always bound, so the key did nothing. Setting it, or `search_config.useCustomInput` in page front matter, is now a build error that says it is no longer needed. Delete it from the site config and from any page front matter.
60. **`Indexer.build(ctx)` takes no entries, and `formatVersion` is gone** (task 244). The stream was always empty, and the field was never read (the manifest's `outputs.*.formatVersion` is what is checked). A third-party indexer loaded through `indexes.<name>.use` changes `build(entries, ctx)` to `build(ctx)` and drops `formatVersion`; it reads the records from `ctx.preindex`.
61. **`scripts/validate-site-config.mjs` is deleted** (task 244). Nothing ran it: `build` already checks the site config, with the file and key path of each problem.
62. **The builder CLI is strict about arguments** (task 244). It reads them with `node:util` `parseArgs`: an unknown flag or an extra positional now stops with the usage (yargs ignored them), and the camelCase spellings (`--includePrivate`) no longer work; use `--include-private`. An unknown command stops too, instead of running `index`.
