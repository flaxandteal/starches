# Install into a Hugo site

In this tutorial you build a working {{ product }} search site from the sample data that ships with the repository: a fresh Hugo site, `{{ cli }} init`, `{{ cli }} build` and `hugo`. At the end you search the site for a place and get a result. The same steps run in the end-to-end test (`packages/cli/test/e2e-hugo.test.ts`), so they are known to work.

For your own data, follow [Getting Started](getting-started.md) instead; it covers the settings to check before you publish.

## What you need

- Node.js 22 or later, and Hugo Extended 0.145 or later.
- A checkout of the {{ product }} repository with `npm ci` run and the CLI built (`npm run build:cli`). The builder needs its native module; `npm run build:native -w packages/builder` makes one if your checkout has none.

In the commands below, `CHECKOUT` is the path to that checkout.

## 1. Create the site

```bash
hugo new site my-site --format yaml
cd my-site
```

This writes an empty Hugo site with a `hugo.yaml` config. `init` edits YAML configs itself; with TOML or JSON it prints the mounts for you to paste.

## 2. Add the sample data

Copy the sample Arches export into `prebuild/`:

```bash
mkdir prebuild
cp -r CHECKOUT/packages/fixtures/data/prebuild/{graphs,business_data,reference_data} prebuild/
rm prebuild/business_data/place-missing-id.json
```

The sample has three resource models (Person, Place and Registry) and 50 resources. `place-missing-id.json` is a deliberately broken record for the builder's own tests, so leave it out.

## 3. Run `init`

The package is not on npm yet, so link the checkout:

```bash
node CHECKOUT/packages/cli/dist/bin.js init --link CHECKOUT
```

`init` writes:

- `{{ product_slug }}/pages/`: a starter page template, and a search card template, for each model;
- `{{ product_slug }}/config/`: the site config, one file per section, filled in from `prebuild/`;
- `{{ product_slug }}/site.ts` and `{{ product_slug }}/components/README.md`, for your own code and components later;
- `package.json` with the frontend libraries, and `node_modules/` linked from the checkout;
- `layouts/_default/` (the base, home and single-page layouts) and `content/` (the home page, the asset page and a draft accessibility statement);
- the module mounts in `hugo.yaml`, so Hugo reads the layouts and scripts from `node_modules/`.

It ends with a "What to update" list. The sample data needs none of it; for your own data, see [Getting Started](getting-started.md#4-update-the-settings-it-lists).

## 4. Build the data and scripts

```bash
node CHECKOUT/packages/cli/dist/bin.js build --out static
```

`build` runs the builder over each business data file, indexes the result, then bundles the page scripts. Into `static/` it writes:

- `pagefind/`: the search index;
- `{{ product_slug }}-manifest.json`: where the build put each output, read by the pages;
- `fgb/`, `flatbush.bin` and `flatbush.json`: the map features and the index that joins them to search results;
- `definitions/`, `cards/` and `page-plans/`: the models and the compiled page templates;
- the components bundle, a page bundle per page type with their shared chunks, the theme stylesheet and MapLibre's stylesheet, each named with a content hash (`{{ product_slug }}-map-<hash>.js`);
- `{{ product_slug }}-files.json`: those names, each with its `integrity`, read by the partials.

It also writes the builder's working files under `prebuild/` (`preindex/`, `fgb/`), which `prebuild/.gitignore` keeps out of git.

## 5. Build the site

```bash
hugo
```

Hugo renders the layouts and copies `static/` into `public/`. `public/` is the finished site.

## 6. Search it

Serve `public/` with any static server, for example:

```bash
python3 -m http.server -d public 8000
```

Open <http://localhost:8000/> and type `Quill` into the search box. A result card for Quill Chapel appears.

## Run it again

Running `init` again changes nothing: it never overwrites a file. After you change the data or the config, run `build --out static` and `hugo` again.
