# Command line

The `{{ cli }}` command is installed by the CLI package. Every command takes `--dir <dir>` (the site directory, default `.`) and `-h`/`--help`.

## Adapters

The CLI does the data side of `init` and `build`; an adapter adds what a site generator needs. `--adapter hugo|plain` picks one. Without the flag it is `hugo` when the site has a Hugo config, otherwise `plain` (an empty folder or plain JavaScript). A site with `astro.config.{mjs,ts,js,cjs}` and no flag stops with "Astro isn't supported yet; use `--adapter plain` for the bundle only." `init` prints which generator it found.

- `hugo`: `init` writes the layouts and content pages and adds the mounts to the Hugo config. `build` writes the page bundles, their shared chunks, the classic scripts and MapLibre's stylesheet to `--out`; the partials link them and build nothing, so run `build --out static` before `hugo`.
- `plain`: `build` bundles the components with your overrides, as the site config lists them.

## `{{ cli }} init`

Sets up an existing site, ready to build. Run it after creating the site (`hugo new site --format yaml`, or an empty folder) and putting the Arches exports in `prebuild/`. It never overwrites a file. Each file is reported as `created`, `edited` or `kept`, so running it twice creates, edits and asks nothing.

| Option | Default | Meaning |
|---|---|---|
| `--link <checkout>` | none | For development until there is an npm package: links the checkout as `node_modules/{{ product_slug }}`, and each of the checkout's `node_modules` entries the site lacks, because the Hugo mounts (the Alizarin wasm) and the site-provided libraries are read from the site's own `node_modules`. |
| `--yes`, `-y` | off | Answers yes to the question before editing a Hugo config. |
| `--no-install` | off | Writes the libraries into `package.json` without running `npm install`. |

It writes, each only if missing:

- `<projectFolder>/pages/<model>.md`: a starter [page template](howto-write-a-page-template.md) for each graph in `prebuild/graphs/resource_models/`, and `<model>.search.md`, a starter search file.
- `<projectFolder>/components/README.md` and `<projectFolder>/site.ts`.
- the [config folder](configuration.md#the-config-folder) `<projectFolder>/config/`, unless the site already has it or a `site.yaml`, or has a legacy `prebuild/prebuild.json`. It is filled in from `prebuild/`, one file per key: `models`, `sources` and `referenceSources` in `prebuild.yaml`, each graph in `graphs/<model>.yaml`, and `permissions.yaml`, `map.yaml` and `components.yaml`, with `search.yaml` and `theme.yaml` holding commented examples (the theme's with its `tokens` as plain YAML):
    - `models`: each graph's id and model file name.
    - `sources`: one per `prebuild/business_data/*.json`, with `searchFor` set to the graphs its resources belong to and a `slugPrefix` from the file name (`place-public.json` gives `PLACE_PUBLIC_`).
    - `referenceSources`: the business data files that hold a record another record links to, read from the related-resource entries in the tiles (the graphs do not name their link targets). They are loaded so linked records show their names; without them every linked record reads "(unknown)". Written only when some record links to another.
    - `graphs.<model>`: `names` from the model's name descriptor (else a guess: the first string node of its first nodegroup, or one whose alias ends in `name` or `name_value`), `excerpt` from its description descriptor or a `description` node, both as `text.index` and `card`, and the first geometry node as `geometry`. A guessed field is commented `# a guess`.
    - `map.minSearchZoom: 6`. It writes no `map.index`: the map joins on Pagefind by default, so map-only results can look up their cards.
    - `permissions.<ModelClassName>`: the model root and each nodegroup a page template or `graphs` field uses, with the parents a nested nodegroup is reached through. Nodegroups nothing uses are left out, so they stay private. The key is the name the builder applies permissions under: the graph's slug, else its name, in PascalCase.
    - `map.presets.home`: a centre and zoom that frame the geometry in the business data, or `[0, 20]` at zoom 2 without any.
    - `components: "*"`, with a comment that every {{ product }} component is included.

    With no graphs in `prebuild/` it writes no config folder, and says to add the data and run `init` again.
- `prebuild/.gitignore`.

It adds the frontend libraries the site installs to the site's `package.json`, creating it if missing and keeping any version already listed, then runs `npm install` if one of them is not in `node_modules`:

| Library | Version |
|---|---|
| `maplibre-gl` | `~5.24.0` (pinned: `@esri/maplibre-arcgis` would otherwise pull 6.x) |
| `@mapbox/mapbox-gl-draw` | `^1.5.1` |
| `@esri/maplibre-arcgis` | `^1.0.0` |
| `swiper` | `^12.0.3` |
| `html-to-pdfmake` | `^2.5.32` |

In a Hugo site (one with `hugo.toml`, `hugo.yaml`, `hugo.json` or `config.{toml,yaml,json}`) it also writes, each only if missing:

- `layouts/_default/baseof.html`: a base layout that loads the head partial.
- `layouts/_default/home.html`: a search home page that renders the map partial.
- `content/_index.md`: the home page content, with `includeSearch: true` and `map: home`.
- `content/asset.md`: the asset page content, using the `asset` layout.
- `content/accessibility.md`: an [accessibility statement](howto-publish-an-accessibility-statement.md) with placeholders for the site owner, set to `draft: true` so Hugo does not publish it until it is completed.

Without a Hugo config it skips these and says so.

Then it adds the mounts below to a YAML Hugo config, and sets `baseURL: /` if `baseURL` is still Hugo's `https://example.org/` placeholder. A config that holds only the keys `hugo new site` writes (`baseURL`, `languageCode` or `locale`, and `title`) is edited without asking. Any other key, `module` included, means someone has configured the site: `init` says which keys it found and asks `continue? [y/N]`, and `--yes` answers yes. Where nobody can answer (not a terminal) and `--yes` is not given, it prints the snippet instead and exits 0. A TOML or JSON config is never edited: `init` prints the snippet and notes that `hugo new site --format yaml` writes a config it can edit. A config that already has the mounts is kept.

The mounts are an alternative to the Hugo module for sites that install from npm. The site's own folders are listed first so that its files win, and `noJSConfigInAssets` stops Hugo writing `jsconfig.json` into the mounted `assets/`:

```yaml
build:
  noJSConfigInAssets: true
module:
  mounts:
    - source: layouts          # also static, assets, i18n and data
      target: layouts
    - source: node_modules/<package>/layouts   # likewise for the other four
      target: layouts
    - source: node_modules/alizarin/dist/alizarin_bg.wasm
      target: static/wasm/alizarin_bg.wasm
    - source: site.yaml
      target: data/site.yaml
    - source: <projectFolder>/config
      target: data/siteconfig
    - source: <projectFolder>
      target: assets/<projectFolder>
```

It ends with "What to update", in this order: the permissions, the guessed `graphs` fields, the map centre, the accessibility statement draft (where `init` wrote one), and the comments in the config folder.

## `{{ cli }} build`

Runs the builder's `etl` for each source in the site config, then `index`, then, with the `plain` adapter, bundles the components with your overrides.

| Option | Default | Meaning |
|---|---|---|
| `--out <dir>` | `public` | Output directory, relative to the site directory. Holds everything, including each resource's business data under `definitions/`. |
| `--include-private` | off | Passed to `etl` and `index`. |

Each source's slugs start with its `slugPrefix` from the site config. A failing step stops the build and the error names it.

The builder runs in the site directory, whichever directory you call `build` from, and `--out` is relative to the site directory too.

A build publishes only what it produced. It first deletes the record outputs of the last build: `prebuild/preindex/`, `prebuild/fgb/`, and `definitions/business_data/`, `fgb/` and `cards/` under `--out`. So a record you delete or make private, or one an earlier `--include-private` build published, does not survive into the next build.

When you run the builder yourself, `etl --site <dir>` (default `docs`) and `index --site <dir>` must name the same folder: `index` reads each resource's business data from `<site>/definitions/business_data`.

## `{{ cli }} template init <model>`

Writes `pages/<model>.md` from the model's graph unless it exists.

## `{{ cli }} template convert <file> [--model <name>]`

Converts an old Handlebars template to the page format. The result is written beside the input as `<name>.md` (a trailing `-hb` is dropped), and the report is printed. See [Write a page template](howto-write-a-page-template.md).

An unknown command prints the usage and exits 1.
