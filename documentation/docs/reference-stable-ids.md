# Stable IDs

The Pagefind hash joins search results to the map within one build, and changes with every build. The `resourceinstanceid` is the identifier that stays the same, so it is the one to store in bookmarks, saved selections and links. See [ADR 0001](decisions/0001-stable-ids.md) for the decision.

## ids.json

Every `index` run writes `ids.json` next to `flatbush.json`. It is minified, and lists the manifest output `ids`. Each entry is `[hash, resourceinstanceid, slug, regcode]`:

```json
[
  ["a1b2c3", "30040168-1b6d-5243-9070-baeea80dd085", "PL_town-hall", 1],
  ["d4e5f6", "7c1f0e52-61a0-5f35-8b35-6c0a2f0f9d11", "PL_old-mill", 3],
  ["0a9b8c", null, "PE_unknown", 0]
]
```

- There is one entry for every indexed record, whether or not it has a location.
- `resourceinstanceid` is `null` for a record that has none (see below).
- `regcode` is the same register code that `flatbush.json` and the FlatGeobuf files use.
- The hash is valid only within the build that wrote the file. `ids.json` is a build output: never store its hashes.

## Order

The first entries are the located records, in the item order of `flatbush.bin` and `flatbush.json`: entry `i` is flatbush item `i`. The records with no location follow, sorted by slug. This lets a reader take the flatbush row of a viewport match and find its ID at the same position.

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

Pages keep two values in `sessionStorage`. Both hold `{id, slug}` pairs, where `id` is the `resourceinstanceid`. A hash is never stored.

- The search context (`<brand>_search_context`) holds `resultIds`, the ordered results of the last search. The asset page matches its own record by `id`, so prev/next still work after a rebuild changed slugs.
- `lastViewedAsset` holds the pair of the asset page last opened. The search page reads it once, to focus that card by its slug.

```json
{ "resultIds": [{ "id": "30040168-1b6d-5243-9070-baeea80dd085", "slug": "PL_town-hall" }] }
```

Search builds the list from `ids.json`, fetched once on the first search. A result missing from `ids.json` (a map-only result, or a site built before `ids.json` existed) is looked up with `data()`.

Values saved by the previous release still read. A `resultIds` entry that is a plain string reads as `{id: null, slug}`, and a `lastViewedAsset` that is not JSON reads as a slug. A pair with no `id` is matched by slug.
