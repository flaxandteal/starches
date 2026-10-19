# How the product name is set

The name of the product is not written into the code or these pages. It is defined once, in `packages/contracts/src/brand.ts` (contract C12), and everything else reads it from there.

## What `brand.ts` holds

| Field | Used for |
|---|---|
| `name` | The display name, such as in page titles and prose |
| `slug` | Lower-case identifier for paths and URLs |
| `elementPrefix`, `cssPrefix`, `eventPrefix` | Custom element names, CSS variables and event names |
| `projectFolder`, `manifestFile`, `configElementId` | Folder, file and element names |
| `cliName`, `npmScope` | The command line tool and the npm scope |

## In these docs

`scripts/brand-to-yaml.mjs` writes `documentation/brand.yml` from `brand.ts`. `documentation/main.py` loads it and exposes `{{ '{{ product }}' }}` (the display name), `product_slug`, `cli` and `element_prefix` to every page. The site title is set from the same value. Run the script before `mkdocs build`:

```bash
node scripts/brand-to-yaml.mjs
mkdocs build --strict -f documentation/mkdocs.yml
```

`brand.yml` is generated and ignored by git.

## Keeping the name out of the code

`node scripts/check-name.mjs` fails if a tracked file uses the name more often than `scripts/name-baseline.json` allows, so new literal uses of the name are caught in `npm run verify`. When you remove uses, lower the baseline with `node scripts/check-name.mjs --update-baseline`.

## Renaming

`node scripts/rename.mjs` rewrites the repository for a new name. After it runs, change `brand.ts` and rebuild these docs to see the new name throughout.
