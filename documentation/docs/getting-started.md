# Getting Started

This guide sets up a new {{ product }} site: you create the site with its own tool, add your Arches data, run `{{ cli }} init`, check the settings it lists, then build.

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| **Node.js** | 20+ | 22+ recommended. Runs the CLI, the builder and `npm install` |
| **Hugo Extended** | 0.145+ | Hugo sites only. Must be the **Extended** edition. [Install guide](https://gohugo.io/getting-started/installing/) |

## 1. Create the site

**Hugo:** create the site with a YAML config, so that `init` can add its mounts for you:

```bash
hugo new site my-site --format yaml
cd my-site
```

With a TOML or JSON config, `init` prints the mounts for you to paste in instead.

**Plain JavaScript:** an empty folder is enough, or an existing one with a `package.json`:

```bash
mkdir my-site
cd my-site
```

Astro is not supported yet. In an Astro site `init` uses the plain adapter, which gives you the component bundle only.

## 2. Add your data

Put your Arches exports under `prebuild/`:

```
prebuild/
  business_data/       # Arches JSON resource exports, one or more files
  graphs/
    resource_models/   # resource model graph JSON files
  reference_data/
    collections/       # controlled vocabulary collection JSON files
```

## 3. Run `init`

Install the CLI, then run `init` in the site folder:

```bash
{{ cli }} init
```

`init` says which site generator it found, then:

- writes a starter page template for each graph under `{{ product_slug }}/pages/`;
- writes the config folder `{{ product_slug }}/config/`, one file per section, filled in from `prebuild/`: the models, one source per business data file, each graph's name and excerpt fields (from the model's descriptors) and a guessed geometry field, the public nodegroups, and a map view that frames your data;
- adds the frontend libraries to the site's `package.json` (creating it if needed) and runs `npm install` (skip that with `--no-install`);
- in a Hugo site, writes the layouts and content pages and adds the mounts to `hugo.yaml`. Every page gets a skip link, the site header, a `main` landmark and the footer; a content page such as the accessibility statement gets breadcrumbs and a page header too. The header shows your Hugo `title` until you set `site.name` (see [Configuration](configuration.md#one-siteyaml)).

`init` never overwrites a file. If your Hugo config has settings beyond the ones `hugo new site` writes, it says what it found and asks before editing it; `--yes` answers yes. Running `init` again changes nothing.

Until the package is published to npm, link a local checkout instead:

```bash
{{ cli }} init --link ../path/to/checkout
```

See [Command line](reference-cli.md) for every option.

## 4. Update the settings it lists

`init` ends with a short "What to update" list. Work through it before you publish:

1. **Permissions** in `{{ product_slug }}/config/permissions.yaml`. Only the nodegroups your page templates and `graphs` fields use are public; everything else stays private. Check that nothing public should be private, and add anything you want shown.
2. **The guessed `graphs` fields.** `init` takes each graph's name field from the model's name descriptor (guessing only when it has none) and picks its first geometry field. Each guess is marked `# a guess`. See [Define search](howto-define-search.md).
3. **The map centre and zoom** under `map.presets.home`.
4. **The accessibility statement** draft in `content/accessibility.md` (Hugo). See [Publish an accessibility statement](howto-publish-an-accessibility-statement.md).
5. **The comments in `{{ product_slug }}/config/`** for the other settings. See [Configuration](configuration.md).

## 5. Build

**Hugo:**

```bash
{{ cli }} build --out static
hugo
```

**Plain JavaScript:**

```bash
{{ cli }} build
```

The output is in `public/`. To preview a Hugo site while you work, run `hugo server` after `{{ cli }} build --out static`.

## Setup checklist

- [ ] Site created (`hugo new site --format yaml`, or an empty folder)
- [ ] Arches exports in `prebuild/`
- [ ] `{{ cli }} init` run
- [ ] Permissions, `graphs` fields, map view and accessibility statement checked
- [ ] Site built
