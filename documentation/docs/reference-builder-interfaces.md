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
| `BuildContext` | `outDir`, `workDir`, `includePrivate`, `minify`, `warn(message)` and `shared` |
| `IndexContext` | `BuildContext` plus `config` (this indexer's entry of `indexes`, without `use`), `preindex` (the records and their registries), `permittedModels` and `filterNames` |
| `IndexEntry` | location, Pagefind hash, register code, id, slug and category of one resource |

An indexer may only return `outputs` keys that the manifest schema defines under `outputs`; anything else fails to compile.

`shared` carries values one indexer produces for a later one, such as the Pagefind catalogue hashes that the ids and spatial outputs need.

## Choosing indexers: `indexes` in `prebuild.json`

Each entry of `indexes` in `prebuild/prebuild.json` runs one indexer. `use` names it: a built-in (`pagefind`, `map`) or a module path relative to the site whose default export is an `Indexer`. Without `use`, the entry's own name is used. The rest of the entry is that indexer's options:

```json
"indexes": {
  "map": { "join": "pagefind", "category": "Category" },
  "relations": { "use": "./indexers/relations.js", "depth": 2 }
}
```

`pagefind` and `map` run whether or not they are listed; set one to `false` to leave it out. Before any indexer runs, the builder checks every entry against its indexer's `configSchema` and stops with one line per problem, such as `prebuild.json: indexes.map.slim: unknown key`.

## Order and `indexes.json`

The builder runs each indexer after the ones named in its `requires`, and fails with the indexer's name if a required one is not in the list. It then writes `indexes.json` in the build directory: `{ "<indexer name>": { "files": {...}, "client": {...} } }`, so a browser client finds its index files without hard-coded paths. The output check validates it against `indexes.schema.json` and that every listed file exists.
