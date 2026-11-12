# Starches Builder

## Overview

Starches Builder is a command-line tool for processing cultural heritage and geospatial data into optimized search indexes and map layers for static websites. The tool transforms structured heritage asset data into efficient formats suitable for public-facing digital archives and heritage information systems.

## Purpose

This tool supports the publication of heritage asset databases by:

- Converting heritage records into searchable text indexes
- Generating optimized geospatial data layers for mapping applications
- Processing ontology definitions and data models for cultural heritage resources
- Building FlatGeobuf spatial indexes for efficient geographic querying
- Filtering and scoping data for public release

## Key Features

- **Text Search Indexing**: Generates Pagefind search indexes for full-text search capabilities
- **Geospatial Processing**: Creates FlatGeobuf format spatial data with R-tree indexing (Flatbush)
- **Data Model Support**: Processes Arches-compatible resource models and ontologies
- **Access Control**: Supports filtering private/sensitive records for public datasets
- **ETL Pipeline**: Extract, transform, and load heritage data from source systems
- **Multi-format Output**: Produces JSON, GeoJSON, and binary spatial formats

## Technical Specifications

**License**: AGPLv3
**Language**: TypeScript/Node.js
**Platform Support**: Linux (x64, ARM64), macOS (x64, ARM64), Windows (x64)
**Key Dependencies**:
- Alizarin (heritage data processing)
- Pagefind (search indexing)
- FlatGeobuf (geospatial encoding)

## Installation

```bash
npm install starches-builder
```

## Usage

### Initialize Project

```bash
starches-builder init [--dir <directory>]
```

Creates the required directory structure and configuration files for a new project.

### Build Search Indexes

```bash
starches-builder index \
  --definitions ./prebuild \
  --preindex ./prebuild/preindex \
  --site ./public
```

**Parameters**:
- `--definitions`: Location of ontology definitions and data models
- `--preindex`: Directory containing pre-processed index data
- `--site`: Output directory for generated public site assets

### Extract and Transform Data

```bash
starches-builder etl \
  --file <resource-file.json> \
  --prefix <resource-prefix>
```

**Parameters**:
- `--file`: Source JSON file containing heritage resource data
- `--prefix`: Namespace prefix for resource identifiers

## Output Structure

The tool generates:

```
public/
├── definitions/
│   ├── graphs/
│   │   ├── resource_models/     # Heritage asset data models
│   │   └── branches/             # Model extensions
│   ├── reference_data/
│   │   └── collections/          # Controlled vocabularies
│   └── business_data/            # Processed resource records
├── pagefind/                     # Search index files
└── fgb/                          # Geospatial data layers
```

## Data Privacy and Security

- Supports filtering of non-public records via scope configuration
- Implements nodegroup-level permissions for field visibility
- Excludes sensitive data models from public builds
- Validates publication status before including records

## Integration

Designed to integrate with:
- **Arches Platform**: Heritage inventory management system
- **Hugo Static Sites**: Via Alizarin theme framework
- **Web Mapping Libraries**: Through FlatGeobuf format support

## Repository

**GitHub**: https://github.com/flaxandteal/starches-builder
**Issues**: https://github.com/flaxandteal/starches-builder/issues

## Author

Phil Weir, Flax & Teal Limited
Email: phil.weir@flaxandteal.co.uk

## License Notice

This software is licensed under the GNU Affero General Public License v3.0 (AGPLv3). Organizations using this software to provide network services must make the complete source code available to users of those services.

## Per-record stages

`runRecords` (`src/run-records.ts`) reads records from a `Source` (today `ArchesExportSource`, `src/sources/arches-export.ts`), in batches of 10, and runs the stages listed in `src/stages/index.ts`, in order, over each record: soft-delete, file-urls, descriptors, meta, thumbnail, related-cache, registries, attach-meta, version-suffix, write-record. A stage takes the record state and returns it, or `null` to drop the record. Add a step by writing a stage and placing it in `recordStages`; the order matters (for example, related-cache must run before attach-meta or the written key order changes).

`runRecords` writes the preindex and the per-register point files under the directories it is given, relative to `ctx.workDir`, and releases each record's WASM memory after its batch. Another input is a new `Source` passed to `runRecords`.

## Emitters

`reindex` loads the preindex and checks record ids, then `plannedIndexers` (`src/emitters/index.ts`) lists the tool indexers (Pagefind and the map unless `search.index` or `map.index` is `false` in the site config, then the site modules `indexes` names by `use`) followed by the definitions emitters, and `runEmitters` (`src/run-emitters.ts`) checks each indexer's options against its `configSchema` and runs them. It then writes the manifest and validates the outputs. Each emitter writes its own output and returns the manifest `outputs` entries it wrote; `buildManifest` lists those plus the fixed ones. The emitters are in `src/emitters/`, in the order they run:

- `pagefind` builds the search index. It leaves the assets, registries and Pagefind catalogue hashes in `ctx.shared.pagefind`.
- `spatial` writes the register `.fgb` files, `global-assets.fgb`, `flatbush.bin` and `flatbush.json`. Rows are keyed on `resourceinstanceid` and it needs no other emitter. It finds the located records itself. With `map.index.join: "pagefind"`, the default while Pagefind runs, it keys on Pagefind hashes instead, reads them from `ctx.shared.pagefind` and must come after `pagefind`; run first, it throws. Not in the Arches list.
- `graphs` writes the permitted graphs and `definitions/graphs/_all.json`, and leaves the models in `ctx.shared.graphs`.
- `reference-data` copies the collections the models use to `definitions/reference_data`.
- `resource-indexes` writes `definitions/business_data/_{graphid}.json`.
- `filter-labels` writes `pagefind/filter-labels.json` and leaves the labels in `ctx.shared.labels`.
- `page-plans` writes `page-plans/{graphid}.json` and leaves the graph ids in `ctx.shared.pagePlans`.
- `cards` works out each model's card schema and leaves it in `ctx.shared.cards`; it writes no file, the schema goes in the manifest.
- `arches-business-data` (Arches list only) writes the chunked `definitions/business_data/{Model}_{n}.json` files.

An emitter that reads `ctx.shared` throws a message naming the emitter it needs if that one has not run. Leave an emitter out of the list and its keys are absent from the manifest. The Arches list runs `pagefind` without `spatial`.
