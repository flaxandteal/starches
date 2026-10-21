# @starches/contracts

The one package the builder and the frontend must agree on (contract C10). It holds types, JSON Schemas and validators only: no runtime dependencies and no behaviour beyond validation.

```sh
npm run build -w @starches/contracts
npm test -w @starches/contracts
```

The main export has no runtime dependencies: types, JSON Schemas (v1: manifest, Pagefind record, spatial outputs, config) and the brand. `validateManifest` and `validateOutputs(dir)`, which need `ajv`, `flatgeobuf` and Node, are behind the `./node` subpath export.

Types and schemas under `src/generated/` are built from `schemas/*.json` by `scripts/gen-types.mjs` during `build` and before `test`; they are not committed.

## Config

`validateConfig(raw)` turns the config Hugo emits into canonical config: `{config, errors, warnings}`. It maps legacy and lowercased keys onto the camelCase keys in `schemas/config.schema.json`, applies the schema defaults, resolves basemap presets (`basemapPresets`) and reports each problem as `<key.path>: <message>`. It has no runtime dependencies: `scripts/gen-types.mjs` compiles the schema to `src/generated/config-validate.js` with ajv standalone code, so it also runs under a strict CSP.

The generated reference page is `documentation/docs/reference-config-schema.md`; rebuild it with `npm run docs:config` from the repository root.

## Runtime interfaces

The `./runtime` subpath exports the provider interfaces, event names, plugin shape and extension points (`src/runtime.ts`), plus `CONTRACTS_VERSION` and `brand`. It uses `import type` for generated config types, so it loads nothing from `src/generated/` and bundles on sites that have not built this package. Core code imports from this subpath, not the main export.

## Builder interfaces

`src/builder.ts` (exported from the main entry) holds `Source`, `Stage`, `Emitter`, `BuildContext`, `SourceRecord` and `IndexEntry`: the shapes the builder pieces and the spreadsheet source code against. Types only; the runner lives in the builder. See `documentation/docs/reference-builder-interfaces.md`.
