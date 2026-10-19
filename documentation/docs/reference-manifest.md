# Build manifest

A build writes `{{ product_slug }}-manifest.json` into its output directory. It says where each output is, so readers do not hard-code paths. Version 1 describes the layout builds produce today; a later `formatVersion` will describe the target layout.

The schema is `packages/contracts/schemas/manifest.schema.json`, and the TypeScript types are generated from it.

## Outputs

Each output has a `path` relative to the build directory, and optionally a `type` and `formatVersion`. A path with a `{placeholder}` stands for a family of files. `text`, `graphs` and `records` are required; builds that write no spatial data omit the rest.

| Key | Today's path | Holds |
|---|---|---|
| `text` | `pagefind` | The Pagefind index. Each record is `pagefind/fragment/<hash>.pf_fragment`. |
| `ids` | `ids.json` | `[hash, resourceinstanceid, slug, regcode]` for every indexed record. See [Stable IDs](reference-stable-ids.md). |
| `spatial` | `flatbush.bin`, with `ids`: `flatbush.json` | The spatial index, and `[hash, regcode]` for each row. |
| `features` | `fgb/global-assets.fgb` | One point per record. |
| `registerFeatures` | `fgb/{registry}.fgb`, with `index`: `fgb/index.json` | One multi-point feature per register, and register slug to register code. |
| `records` | `definitions/business_data/{slug}.json` | Asset data, named by slug. |
| `recordIndex` | `definitions/business_data/_{graphid}.json` | Per-model record lists. |
| `graphs` | `definitions/graphs/resource_models/{name}.json`, with `index`: `definitions/graphs/_all.json` | Resource model graphs. |
| `reference` | `definitions/reference_data/collections/{id}.json` | Reference collections. |
| `filterLabels` | `pagefind/filter-labels.json` | Display labels for filters. |
| `pagePlans` | `page-plans/{graphid}.json`, with `formatVersion` 1 | One compiled [page template](reference-page-templates.md) per model that has one. Present only when a plan was written. |

Pagefind hashes are valid within one build only. Do not store them; store `resourceinstanceid`.

## Models and registers

`models` is keyed by graph id, with a `name` and optionally a `template`, `slugPrefixes` and `pagePlan`. `pagePlan: true` means `outputs.pagePlans` has a file for that model; `validateOutputs` reports an error when it is missing. `registers` lists `{slug, label?}`, sorted by slug, each slug once.

## Example

```json
{
  "formatVersion": 1,
  "buildId": "2026-10-19T09:00:00Z",
  "outputs": {
    "text": { "path": "pagefind" },
    "spatial": { "path": "flatbush.bin", "ids": "flatbush.json" },
    "features": { "path": "fgb/global-assets.fgb" },
    "registerFeatures": { "path": "fgb/{registry}.fgb", "index": "fgb/index.json" },
    "records": { "path": "definitions/business_data/{slug}.json" },
    "graphs": {
      "path": "definitions/graphs/resource_models/{name}.json",
      "index": "definitions/graphs/_all.json"
    },
    "filterLabels": { "path": "pagefind/filter-labels.json" }
  },
  "models": {
    "076f9381-7b00-11e9-8d6b-80000b44d1d9": { "name": "Heritage Place" }
  },
  "registers": [{ "slug": "local" }, { "slug": "state" }]
}
```

## How pages use it

Each page starts one request for `{{ product_slug }}-manifest.json` when its script loads, and all code on the page shares the result. From it the pages take:

- every output path: the Flatbush and FGB files, the definitions client's graph, record, reference and record-index files;
- each model's `template`, in place of the built-in template table;
- `slugPrefixes`: an asset page whose slug starts with a model's prefix loads through that model. When no model in the manifest has prefixes, the page keeps its built-in check for `MAR` and `MAL` slugs.

Without a manifest (it is missing, or cannot be read), every page uses today's paths exactly, so existing builds keep working. A manifest whose major `formatVersion` is not 1 is not used, and the page shows an error message at the top of `<main>` and logs it to the console.

## Checking a build

`validateOutputs` reads a build directory and returns `{errors, warnings}`. Each issue is `{file, message}`. It lives behind the `./node` entry, because it needs Node and a few dependencies; the main entry has none.

```js
import { validateOutputs } from '@starches/contracts/node';

const { errors, warnings } = await validateOutputs('export');
for (const issue of errors) console.error(`${issue.file}: ${issue.message}`);
```

Errors include a missing or invalid manifest, an unsupported `formatVersion`, unsorted registers, a listed file missing on disk, and records or spatial files that break their schema. Without a manifest it reports that and checks today's default layout.

Warnings are known gaps against the target layout: features that still carry `content`, `meta` and `filters`, no `ids.json` alongside the spatial files, and records with no `resourceinstanceid`.

## How the builder writes it

Every `index` run writes `{{ product_slug }}-manifest.json` at the root of the output directory, then checks the output with `validateOutputs`. It lists only the outputs the run wrote: `pagePlans` is absent when no model has a page template, the spatial files are absent when no asset has a location, and `filterLabels` is absent when no register names resolved. In FOR_ARCHES mode there are no spatial outputs and no `ids`.

Registers are sorted by slug, and each slug's position in `registers` is its `regcode` bit (`2 ** index`). Adding a register can therefore change the `regcode` of the registers after it; the frontend reads them all from the same build.

A model's `template` and `slugPrefixes` come from `graphSettings` in `prebuild/prebuild.json`, keyed by graph id. They appear in the manifest only when set:

```json
{
  "graphSettings": {
    "076f9381-7b00-11e9-8d6b-80000b44d1d9": {
      "template": "heritage-place",
      "slugPrefixes": ["place"]
    }
  }
}
```

Validation problems are printed with their file. By default the build still succeeds. Pass `--strict-outputs` to fail the build when there are errors (warnings never fail it):

```sh
{{ cli }}-builder index --strict-outputs
```
