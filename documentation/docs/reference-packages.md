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

## Components

Web components for the search UI, and the plain-HTML binding they share. Their tests are `test/*.browser.test.ts`, run in Chromium by the root `browser` project.

- `bind(root, data)` fills plain HTML from data through `data-field`, `data-attr`, `data-each`, `data-if` and `data-markdown`. See [binding attributes](reference-binding-attributes.md).
- A site customises a component with one `<template data-<slug>="<name>">` in the page: its markup (bound with `data-field`) and an optional `<style>`. The card renders that instead of its default. The style is read once into a constructable stylesheet and adopted inside the card, so it is scoped to the card and passes a strict `style-src`.
- A template whose name has no component defines `<elementPrefix>-<name>` on load (`definePageComponents()`), rendering only that layout.
- `ResultCard` is plain Lit (`static styles`, `static properties`, `render()`). Its default markup exposes `part="card"`, `title`, `image` and `excerpt` for `::part()`, and reads the `--<cssPrefix>-card-gap` token. `defaultComponents` lists the names that ship a default.

The structure styles (focus-visible, screen-reader-only text, reduced motion) always apply, with or without a page template. The root `package.json` lists `packages/components/src/**` in `sideEffects`, so the bundle that imports the components only for their registration is not tree-shaken to nothing.

## UI build (`ui-build`)

Build step that bundles the shipped components and turns a site's component files into page templates.

- `buildUi({siteDir, outDir})` writes `<outDir>/<slug>-components.js` (the same for every site) and `<outDir>/<slug>-templates.html`, one `<template data-<slug>="<name>">` per `<siteDir>/<projectFolder>/components/*.html|.css`, with the `.css` in a leading `<style>`. It returns `{file, templates, overrides}`.
- A file containing `</template>` is refused. A `.css` with no `.html` and no default component of that name is an error.
- `buildUi` gives esbuild an explicit alias to the components and contracts sources, found from the file's own location. It cannot use the root `tsconfig.json` `paths`: esbuild ignores them for files under a site's `node_modules`. The same code runs from source in tests and inside the bundled CLI.
- The CSP spike (`test/csp.spike.test.ts`) loads the page under the strictest policy we ship in chromium, firefox and webkit. A missing browser skips its case unless `CI` is set.

See [customising a component](howto-customise-a-component.md).

## Templates

Parses the Markdown page format into a typed, JSON-plain AST. It is type-checked with no DOM types. The format is described in [page templates](reference-page-templates.md).

- `parse(source)` returns `{page, errors}` and never throws. Every problem is an entry in `errors`, with the line it is on and the allowed forms.
- `parseFieldRule(text, line)` parses one field rule (`name_value, where use_type is Primary, else the first`). It is exported because search definitions use the same rules.
- `plan(page, graph)` takes a parsed page and a graph's JSON (the bare graph or the file's `{graph: [g]}` wrapper) and returns `{plan, errors, warnings}`. It expands each alias to its node chain, marks the cardinality-n loop steps and the list leaves that flatten, sets `repeatsOn` for groups, and checks `where` fields. The plan is plain JSON. It does not import Alizarin: empty aliases are skipped and the last of two nodes sharing an alias wins, with a warning, as in Alizarin.
- `indexGraph(graph)` and `closest(name, candidates)` are the alias index and the did-you-mean helper the planner uses.
- `parse` checks only the shape of a field target (an alias or a dotted path). Checking it against a graph is the planner's job.
- `scaffold(graph)` returns a starter template for a graph: one `###` group per nodegroup in card `sortorder`, one field line per data node. Its output parses and plans against the same graph with no errors.
- `convertHb(source, {model})` converts a Handlebars `*-hb.md` template and returns `{markdown, report}`. What it cannot convert becomes a `<!-- TODO -->` comment in the markdown and an entry in `report.todo`. The result parses with no errors but is not promised to render the same as the original.
- `renderPlan(resource, plan)` from the `/runtime` subpath resolves only the fields a plan names on a loaded Alizarin resource and returns sections, groups, rows, fields and values as plain data. `renderSection` renders one section, and `resolveField(resource, rule, tileId?)` resolves one field (the builder reuses it). The runtime imports nothing from Alizarin: it calls methods on the resource it is given, so any Alizarin version works.

The builder bundles templates with tsup and its jest tests map it to the source, both through the builder's own `tsconfig.json` `paths` and `jest.config.js`.

## CLI

The installable command. Its name comes from `brand.cliName`.

```sh
npm run build:cli
```

`scripts/build-cli.mjs` bundles `packages/cli/src/bin.ts` into `packages/cli/dist/bin.js` with esbuild and the workspace aliases, so Node runs it without the other folders being packages (npm dependencies stay external). It also writes `bin` into the CLI's `package.json`, the only package file left; a test checks the two agree. `npm test` builds it first, because the CLI tests spawn `dist/bin.js`.

- `init` sets up the project folder and never overwrites a file.
- `build` runs the builder's `etl` per source and `index`, then bundles the UI.
- `template init <model>` and `template convert <file>` wrap the template scaffolder and converter.

The builder is the one workspace the CLI finds at runtime, by resolving its package. It is run through its bin. Set `<SLUG>_BUILDER_BIN` (the brand slug in capitals) to use a different one, as the tests do.
