# Builder interfaces

The types the builder's pieces code against, exported from the main entry of the contracts package. They are types only; the runner that calls them is builder code.

## Two phases

1. **Per record, per source file.** A `Source` yields `SourceRecord` values, each `Stage` transforms or drops them, and one `IndexEntry` per record is streamed to the preindex.
2. **Whole build.** Each `Indexer` reads every preindex entry and writes its own output.

The preindex is the boundary, so a site can rebuild one source without redoing the others.

## Interfaces

| Interface | Purpose |
|---|---|
| `Source` | `graphs(ctx)` yields graphs and collections; `records(ctx)` yields resources with their graph id |
| `Stage` | `(record, ctx) => Promise<record or null>`; null drops the record |
| `Indexer` | `{ name, formatVersion, configSchema, requires, build(entries, ctx) }`; writes its own output and returns an `IndexOutput` |
| `IndexOutput` | `{ outputs, files, client }`: the manifest `outputs` entries, the files written (role to path under the build directory) and what the indexer's browser client needs; all optional |
| `BuildContext` (also `IndexContext`) | `outDir`, `workDir`, `includePrivate`, `minify`, `warn(message)` and `shared` |
| `IndexEntry` | location, Pagefind hash, register code, id, slug and category of one resource |

An indexer may only return `outputs` keys that the manifest schema defines under `outputs`; anything else fails to compile.

`shared` carries values one indexer produces for a later one, such as the Pagefind catalogue hashes that the ids and spatial outputs need.

## Order and `indexes.json`

The builder runs each indexer after the ones named in its `requires`, and fails with the indexer's name if a required one is not in the list. It then writes `indexes.json` in the build directory: `{ "<indexer name>": { "files": {...}, "client": {...} } }`, so a browser client finds its index files without hard-coded paths. The output check validates it against `indexes.schema.json` and that every listed file exists.
