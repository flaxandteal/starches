# @starches/contracts

The one package the builder and the frontend must agree on (contract C10). It holds types, JSON Schemas and validators only: no runtime dependencies and no behaviour beyond validation.

```sh
npm run build -w @starches/contracts
npm test -w @starches/contracts
```

The main export has no runtime dependencies: types, JSON Schemas (v1: manifest, Pagefind record, spatial outputs) and the brand. `validateManifest` and `validateOutputs(dir)`, which need `ajv`, `flatgeobuf` and Node, are behind the `./node` subpath export.

Types and schemas under `src/generated/` are built from `schemas/*.json` by `scripts/gen-types.mjs` during `build` and before `test`; they are not committed.
