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
├── indexTemplates/           # Handlebars templates for search indexing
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
3. Processes each resource through the Handlebars index template (defined in `prebuild.json` → `graphs.<graph>.text.template`)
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
| `cards` | nothing: each model's card schema goes in the manifest |

The `spatial` emitter keys its rows (and the record's feature in `global-assets.fgb`) on the record's `resourceinstanceid`, so the map works without Pagefind. To join them on Pagefind hashes, so search results and the map match without loading fragments, set this in `prebuild/prebuild.json`:

```json
"indexes": { "map": { "join": "pagefind" } }
```

The manifest's `outputs.spatial.key` says which (`record` or `pagefind`). Joined, `pagefind` runs first and `flatbush.json` is keyed on hashes. With record keys the map list resolves each record from its feature, with no fragment, and search results do not match the map's rows: use `join: pagefind` when both are on the page.

Joined, `global-assets.fgb` is slim by default: each feature carries its geometry, `hash`, `regcode`, `filters` and `category`, and cards load from the record's Pagefind fragment. Set `indexes.map.slimFgb: false` to write the full card into every feature instead. With record keys the file is always full. The map page reads the whole file once, the first time it needs it, and answers every later viewport and nearest-feature query from memory.

`indexes.map.category` names the filter whose first value becomes each map point's `category`, as `"Category"` did when it was built in. Without it, points have no category.

With `FOR_ARCHES=true` the build is for importing back into Arches: `spatial` is left out, and `arches-business-data` is added to write the resources in chunks per model.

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

`graphs` in `prebuild.json` says, for each graph, which fields hold the map geometry, the thumbnail and the search filters, and which index template gives its search text. Fields are page-template rules, so an alias such as `geospatial_coordinates` stands for its whole path:

```json
{
    "graphs": {
        "*": { "text": { "template": "_unknown-index-hb.md" } },
        "HeritageItem": {
            "fields": {
                "geometry": "geospatial_coordinates",
                "Category": "monument_type, all, then ancestors.0",
                "images": "images"
            },
            "geometry": "geometry",
            "filters": ["Category"],
            "thumbnail": { "field": "images" },
            "text": { "template": "heritage-asset-index-hb.md" }
        }
    }
}
```

A field takes the first tile's values unless its rule says `all`. `then` walks properties of each value, as the old dynamic filters did. Every key is described in [Define how a model is searched](howto-define-search.md).

Index templates are Handlebars markdown files in `prebuild/indexTemplates/`. They use the same Alizarin syntax as asset page markdown templates (see [Templates](templates.md#markdown-templates)). `"*"` gives the template for graphs with no entry of their own.
| `path` | Alizarin path to the filter value. Use `*` for cardinality-n traversal |

**Path details:**
- Use `*` to traverse through cardinality-n nodes (e.g. `construction_phases.*`)
- Use `ancestors.0` to group by the parent concept in the hierarchy
- The path determines what values appear as filter options

The frontend rendering of each filter option is controlled by the `filter-list-template.html` Handlebars template (see [Templates](templates.md)).
