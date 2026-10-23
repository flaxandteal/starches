# Command line

The `{{ cli }}` command is installed by the CLI package. Every command takes `--dir <dir>` (the site directory, default `.`) and `-h`/`--help`.

## Adapters

The CLI does the data side of `init` and `build`; an adapter adds what a site generator needs. `--adapter hugo|plain` picks one. Without the flag it is `hugo` when the site has a Hugo config, otherwise `plain`.

- `hugo`: `init` writes the layouts and content pages and prints the Hugo config snippet. `build` has no bundling step, because `js.Build` in the partials bundles the components.
- `plain`: `init` writes `<projectFolder>/site.json` (site config, with `"components": []`); `build` bundles the components with your overrides.

## `{{ cli }} init`

Creates `<projectFolder>/` in the site, and never overwrites a file. Each file is reported as `created` or `kept`, so running it twice changes nothing.

- `pages/<model>.md`: a starter [page template](howto-write-a-page-template.md) for each graph in `prebuild/graphs/resource_models/`.
- `search/<model>.yaml`: a [search definition](howto-define-search.md) indexing the model's string fields, with a commented-out `card` showing an `excerpt` line.
- `components/README.md`: where component overrides go.

In a Hugo site (one with `hugo.toml`, `hugo.yaml`, `hugo.json` or `config.{toml,yaml,json}`; run `hugo new site` first) it also writes, each only if missing:

- `layouts/_default/baseof.html`: a base layout that loads the head partial.
- `layouts/_default/home.html`: a search home page that renders the map partial.
- `content/_index.md`: the home page content, with `includeSearch: true` and a neutral `center` and `zoom`.
- `content/asset.md`: the asset page content, using the `asset` layout.
- `content/accessibility.md`: an [accessibility statement](howto-publish-an-accessibility-statement.md) with placeholders for the site owner, set to `draft: true` so Hugo does not publish it until it is completed.

Without a Hugo config it skips these and says so. It never writes or edits the Hugo config.

If `prebuild/prebuild.json` is missing, `init` runs the builder's own `init` in a temporary directory and copies only the `prebuild/` files the site does not have.

It then prints a Hugo config snippet, an alternative to the Hugo module for sites that install from npm. Pasted in as the only change to the Hugo config, it gives a site that builds. The site's own folders are listed first so that its files win, and `noJSConfigInAssets` stops Hugo writing `jsconfig.json` into the mounted `assets/`:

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
    - source: <projectFolder>
      target: assets/<projectFolder>
```

## `{{ cli }} build`

Runs the builder's `etl` for each source in `prebuild/prebuild.json`, then `index`, then precompiles the Handlebars templates to `<out>/js/precompiled-templates.js`, then, with the `plain` adapter, bundles the components with your overrides.

| Option | Default | Meaning |
|---|---|---|
| `--out <dir>` | `public` | Output directory. Holds everything, including each resource's business data under `definitions/`. |
| `--include-private` | off | Passed to `etl` and `index`. |

The four templates (`result-card-template.html`, `filter-list-template.html`, `asset-nodegroup-template.html`, `map-dialog-template.html`) each come from the site's `static/templates/` if it has that file, and otherwise from the installed package's own `static/templates/`. If neither has one, the `templates` step fails and names the file. To control this yourself, put a `<slug>.templates.json` in the site folder (the builder's `precompileTemplates --config` format) and `build` uses it instead.

Each source's slugs start with its `slugPrefix` from `prebuild.json`. A failing step stops the build and the error names it.

When you run the builder yourself, `etl --site <dir>` (default `docs`) and `index --site <dir>` must name the same folder: `index` reads each resource's business data from `<site>/definitions/business_data`.

## `{{ cli }} template init <model>`

Writes `pages/<model>.md` from the model's graph unless it exists.

## `{{ cli }} template convert <file> [--model <name>]`

Converts a Handlebars template. The result is written beside the input as `<name>.md` (a trailing `-hb` is dropped), and the report is printed. See [Write a page template](howto-write-a-page-template.md).

An unknown command prints the usage and exits 1.
