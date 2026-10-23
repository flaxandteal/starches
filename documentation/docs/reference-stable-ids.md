# Stable IDs

The Pagefind hash joins search results to the map within one build, and changes with every build. The `resourceinstanceid` is the identifier that stays the same, so it is the one to store in bookmarks, saved selections and links. See [ADR 0001](decisions/0001-stable-ids.md) for the decision.

## Records without an ID

The build fails if any record has no `resourceinstanceid`, naming the slugs. Fix them at source, or accept them with `--allow-missing-ids` on the command line:

```sh
{{ cli }}-builder index --allow-missing-ids
```

or `allowMissingIds` in `prebuild/prebuild.json`:

```json
{
  "allowMissingIds": true
}
```

With it set, the build prints the same list as a warning and writes `null` as those records' ID. A duplicate slug or duplicate ID always fails the build.

## What pages store

Pages keep two values in `sessionStorage`. A Pagefind hash lasts only as long as one build, so the navigation context is tied to a build.

- The navigation context (`<brand>_search_context`) is saved when a person opens a record from a list. It holds the tool's `source`, the manifest's `buildId`, the ordered `refs`, the `position` of the opened record, its `slug`, and the `backUrl` of the list. For search, the refs are Pagefind hashes. The asset page asks the tool's resolver (`navigation:<source>`) for the records at `position - 1` and `position + 1` only. It hides prev/next when the `buildId` differs, the `slug` is not the page's own, or the source has no resolver.
- `lastViewedAsset` holds the pair of the asset page last opened. The search page reads it once, to focus that card by its slug.

```json
{ "source": "pagefind", "buildId": "2026-10-23T09:00:00.000Z-a1b2c3", "refs": ["en_3c1f", "en_90ab"], "position": 0, "slug": "PL_town-hall", "backUrl": "/search/?searchTerm=hall" }
```

A `lastViewedAsset` that is not JSON reads as a slug. A context saved by the previous release (with `resultIds`) is ignored, so prev/next stay hidden until the next search result is opened.
