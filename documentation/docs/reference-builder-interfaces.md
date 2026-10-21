# Builder interfaces

The types the builder's pieces code against, exported from the main entry of the contracts package. They are types only; the runner that calls them is builder code.

## Two phases

1. **Per record, per source file.** A `Source` yields `SourceRecord` values, each `Stage` transforms or drops them, and one `IndexEntry` per record is streamed to the preindex.
2. **Whole build.** Each `Emitter` reads every preindex entry and writes its own output.

The preindex is the boundary, so a site can rebuild one source without redoing the others.

## Interfaces

| Interface | Purpose |
|---|---|
| `Source` | `graphs(ctx)` yields graphs and collections; `records(ctx)` yields resources with their graph id |
| `Stage` | `(record, ctx) => Promise<record or null>`; null drops the record |
| `Emitter` | `{ name, formatVersion, emit(entries, ctx) }`; writes its own output and returns its manifest `outputs` entries |
| `BuildContext` | `outDir`, `workDir`, `includePrivate`, `minify`, `warn(message)` and `shared` |
| `IndexEntry` | location, Pagefind hash, register code, id, slug and category of one resource |

An emitter may only return keys that the manifest schema defines under `outputs`; anything else fails to compile.

`shared` carries values one emitter produces for a later one, such as the Pagefind catalogue hashes that the ids and spatial outputs need.
