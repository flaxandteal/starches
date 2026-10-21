# Packages

Browser code shared by pages lives in plain folders under `packages/`: sources and tests only, with no `package.json` of their own. Each is imported by its npm scope and folder name, such as `@<scope>/core`, where `<scope>` is the brand's `npmScope`. The import resolves through the root `tsconfig.json` `paths`, the esbuild and Vitest aliases (`workspaceAliases()` in `scripts/verify.mjs`) and the Hugo mounts. Their tests run in the root Vitest `packages` project.

## Core

Headless core: no DOM, no rendering engines. It runs in Node and in the browser bundle. `npm run typecheck` checks it against the ES2022 library with no DOM types, so a stray `document` fails the build.

It imports only the contracts package's runtime subpath (never its barrel).

- Exports: `CORE_CONTRACTS_VERSION`, `slugify`.
- `createSiteInstance({ target })` returns the instance: `provide`/`get` for providers (first `provide` per name wins) and `on`/`emit` for typed events on `target`.
- Subpaths (`/spatial`, `/pagefind`, `/alizarin`) are added by the providers that need them.

### The `alizarin` subpath

`createRecords(alizarin, { paths, customDatatypes })` sets up the Alizarin static client once and returns `{ init, load, graphManager }`.

- `load(slug, model?)` gives `{ asset, meta }`, where `meta` has the resource id, geometry, centre point and title.
- The caller passes the loader's exports (client, stores, `wasmReady`) and the data paths, so core never imports Alizarin and the WASM loader stays swappable.
- Alizarin is an optional peer dependency: a site without detail pages never installs it.

## Relations provider (`ros-madair`)

Optional relations provider: finds the resources linked to and from a resource, and lists a model's resources page by page, using the Ros Madair index. It runs on the v1 engine (`SparqlStore`); the engine is loaded with `import()` on first use and nothing in core imports this package.

```ts
import { createRelations } from '@<scope>/ros-madair';

const relations = createRelations({ wasmModule, indexBaseUrl, rdfBaseUri });
const links = await relations.related(resourceId);
const search = await relations.modelResources(graphId);
const firstPage = await search.loadNext();
```

- `wasmModule`, `indexBaseUrl` and `rdfBaseUri` are the `relations` config keys.
- `onMetaDiscovered` is called with the names and slugs found while resolving links.
- `query` is not supported by the v1 engine and rejects.
- `related` returns full `Relation` records, not the bare ids of the `Relations` contract, until the contract is widened.
- The `window.sparqlStore` debug global that the page code set is deliberately removed: this package has no DOM.
