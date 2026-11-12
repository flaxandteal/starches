# Data Pipeline

This page covers how heritage data flows from Arches JSON exports into the search indexes and map tiles that power the static site.

## Required Data

### Directory Structure

```
prebuild/
├── business_data/           # Arches JSON resource exports
│   ├── registries.json
│   ├── aai_merged.json
│   └── buildings_*.json     # Supports regex patterns
│
├── graphs/
│   ├── resource_models/     # Resource model definition files
│   └── branches/            # Branch definition files
│
├── reference_data/
│   └── collections/         # Controlled vocabulary collections
│
├── preindex/                # Generated: pre-processed index data
├── fgb/                     # Generated: FlatGeobuf spatial tiles
│
├── prebuild.json            # ETL configuration
├── graphs.json              # Graph definitions list
└── permissions.json         # Access control rules
```

### Data Sources

**Business data** (`business_data/`) — JSON files exported from Arches containing the actual heritage resource data. Each file can contain resources from one or more resource models.

**Graphs** (`graphs/`) — Resource model and branch definitions that describe the structure of the heritage data. These define the node hierarchy that Alizarin traverses.

**Reference data** (`reference_data/collections/`) — Controlled vocabularies (concept collections) used for lookups like place types, heritage categories, etc.

## ETL Pipeline

The ETL (Extract-Transform-Load) process is run by `starches-builder`:

### Step 1: ETL — Extract and Transform

```bash
npx starches-builder etl --file ./prebuild/business_data/data.json --prefix qld- --summary
```

This step:
1. Loads the resource model graphs via Alizarin
2. Reads the business data JSON files specified in `prebuild.json` sources
3. Builds each resource's search text and excerpt from the field rules in `prebuild.json` → `graphs.<graph>.text.index` and `card`
4. Generates pre-processed data in `prebuild/preindex/`
5. Generates FlatGeobuf spatial tiles in `prebuild/fgb/` using the geometry paths from `prebuild.json`

### Step 2: Index — Build Search Indexes

```bash
npx starches-builder index --site docs
```

This step:
1. Reads the pre-processed data from `prebuild/preindex/`
2. Generates Pagefind search indexes in the `docs/` output directory
3. The indexes enable full-text search on the static site

### Combined Pipeline

The `reindex` npm script runs the full pipeline:

```bash
npm run reindex
```

This clears existing indexes, pre-processes each business data file, then runs the full reindex.

### What the index step writes

`index` runs a list of emitters in order. Each writes one kind of output, and the build manifest records what was written.

| Emitter | Writes |
|---------|--------|
| `pagefind` | the search index |
| `spatial` | FlatGeobuf files per register, `flatbush.bin` and `flatbush.json` |
| `graphs` | the permitted resource models, and `definitions/graphs/_all.json` |
| `reference-data` | the collections the models use |
| `resource-indexes` | `definitions/business_data/_{graphid}.json`, a name and id list per model |
| `filter-labels` | `pagefind/filter-labels.json`, readable names for the registers |
| `page-plans` | `page-plans/{graphid}.json`, compiled page templates |
| `cards` | the card store under `cards/`; each model's card schema goes in the manifest |

While Pagefind runs, the `spatial` emitter keys its rows (and the record's feature in `global-assets.fgb`) on Pagefind hashes, so search results and the map match and each map point finds its card. That is `map.index.join: pagefind`, the default. With Pagefind left out (`search.index: false`) it keys them on the record's `resourceinstanceid` (`join: record`), so the map works without Pagefind. `join: record` while Pagefind runs is a build error: map cards are looked up by Pagefind hash, so no map point could find its card.

The manifest's `outputs.spatial.key` says which (`record` or `pagefind`). Joined, `pagefind` runs first and `flatbush.json` is keyed on hashes. With record keys the map list resolves each record from its feature, with no fragment.

Joined, `global-assets.fgb` is slim by default: each feature carries its geometry, `hash`, `regcode`, `filters` and `category`, and cards load from the card store. Set `map.index.slimFgb: false` to write the full card into every feature instead. With record keys the file is always full. The map page reads the whole file once, the first time it needs it, and answers every later viewport and nearest-feature query from memory.

`map.index.category` names the filter whose first value becomes each map point's `category`, as `"Category"` did when it was built in. Without it, points have no category.

With `FOR_ARCHES=true` the build is for importing back into Arches: `spatial` is left out, and `arches-business-data` is added to write the resources in chunks per model.

## How card data reaches the front end

A result card needs a title, link, location, thumbnail and the model's card fields. The builder writes those for every record to a **card store**, keyed by the record's Pagefind hash, so the front end reads small files it already knows the path of (from the manifest) rather than one Pagefind fragment per card. Each card holds `title`, `url`, `slug`, `location`, `thumbnailUrl`, `thumbnailAltText` and the card fields (the excerpt is `rawContent`), without the geometry. Empty values are left out.

`indexes.cards` chooses the layout:

```json
"indexes": { "cards": { "store": "sharded", "shardSize": 200 } }
```

| `store` | Files | Use |
|---------|-------|-----|
| `"single"` (default) | `cards/cards.json`, a map from hash to card | Small and mid-size sites. Quartz, 1,798 records, is about 161 KB gzip without the long excerpt. |
| `"sharded"` | `cards/<n>.json` with `shardSize` records each (default 200), and `cards/index.json` mapping each hash to its shard number | Sites where one file is too large to load at once. |

The manifest's `outputs.cards` records the mode and paths. Hashes change on every build, so the store belongs to one build, as the rest of the hash-keyed data does. `validateOutputs` reports a Pagefind hash with no card, and a shard the index lists that is missing. Pagefind `meta` holds only `title` and `slug`; `slug` is how the catalogue maps hashes to records.

## Source Configuration

Each entry in `prebuild.json` → `sources` defines a data file to process:

```json
{
    "resources": "prebuild/business_data/registries.json",
    "public": true,
    "searchFor": ["3a6ce8b9-0357-4a72-b9a9-d8fdced04360"],
    "slugPrefix": "REG_",
    "dependencies": [
        "prebuild/business_data/persons_merged.json"
    ]
}
```

| Field | Description |
|-------|-------------|
| `resources` | Path to the JSON file. Supports regex patterns (e.g. `buildings_.*.json`) |
| `public` | Whether these resources are publicly accessible |
| `slugPrefix` | Prefix for generated URL slugs (e.g. `REG_` produces slugs like `REG_12345`) |
| `searchFor` | Optional: only process resources matching these resource model UUIDs |
| `dependencies` | Additional JSON files needed for related/linked resources |

## Graph Configuration

`graphs` in `prebuild.json` says, for each graph, which fields hold the map geometry, the thumbnail and the search filters, and which fields give its search text and excerpt. Fields are page-template rules, so an alias such as `geospatial_coordinates` stands for its whole path:

```json
{
    "graphs": {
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
            "text": { "index": ["names"] },
            "card": ["excerpt"]
        }
    }
}
```

A field takes the first tile's values unless its rule says `all`. `then` walks properties of each value, as the old dynamic filters did. Every key is described in [Define how a model is searched](howto-define-search.md).

The search text is `text.index` and the excerpt is the `excerpt` card field. A graph with neither indexes its title and has an empty excerpt. `"*"` gives `text.characters` and `text.warnOnly` for graphs with no entry of their own.

The builder runs Alizarin on WASM, so tile filters and conditional permissions apply: a value withheld by `permissions.json` is not in the search text or the excerpt. `ALIZARIN_BACKEND=napi` selects the native backend, which ignores both and prints a warning. When one `text.index` entry alone gives more than ten times `text.characters`, the build warns and names the entry.
| `path` | Alizarin path to the filter value. Use `*` for cardinality-n traversal |

**Path details:**
- Use `*` to traverse through cardinality-n nodes (e.g. `construction_phases.*`)
- Use `ancestors.0` to group by the parent concept in the hierarchy
- The path determines what values appear as filter options

The frontend rendering of each filter option is controlled by the plain-HTML `filter-list-template.html` (see [Templates](templates.md)).
