# Customise a component

Drop plain files into your site. The build (or the Hugo partial) puts them in the page as templates, and the components render them. No site JavaScript is built.

## Folder layout

```
<site>/
  <projectFolder>/
    components/
      result-card.html     replaces the card's markup
      result-card.css      its styles, scoped to the card
      map-popup.html       replaces the map marker popup (and map-popup.css)
      opening-hours.html   a new component (optional .css beside it)
```

`<projectFolder>` is the brand's project folder (see [How the name is set](explanation-naming.md)). The component name is the file's basename. It must be lowercase letters, digits and hyphens, starting with a letter; anything else fails the build and names the file.

## Replace a component's markup and design

Write the markup with the [binding attributes](reference-binding-attributes.md), and put the look in the `.css`. Either file can be given alone: a `.css` with no `.html` restyles the default markup. The structure styles (focus outline, screen-reader-only text, reduced motion) always apply.

The card's default markup also exposes `part="card"`, `part="title"`, `part="image"` and `part="excerpt"`, and takes every colour and space from design tokens, so a site stylesheet can adjust the default without replacing it:

```css
<elementPrefix>-result-card::part(title) { font-size: 1.25rem; }
:root { --<cssPrefix>-card-gap: 1rem; }
```

Tokens pass into the card's shadow DOM, so a theme's `:root` block reaches it. To restyle the card, override these:

| Token | What it sets |
|---|---|
| `--<cssPrefix>-card-gap` | space between the image, title and excerpt |
| `--<cssPrefix>-card-padding` | space inside the card |
| `--<cssPrefix>-card-border` | border colour (follows `--<cssPrefix>-color-border-default` unless set) |
| `--<cssPrefix>-color-text-default` | text colour |
| `--<cssPrefix>-color-text-link`, `-link-hover`, `-link-visited` | link colours |

The card gives these no fallback, so the theme file must be loaded with the components. The one exception is the focus ring, which falls back to `currentColor` so focus stays visible with no theme.

## Style a component with the page's own stylesheets

A component draws in shadow DOM, so a theme's page CSS (Bootstrap classes, a design system) does not reach its markup. To use the theme's classes, put `data-light-dom` on the outer element of `section.html` or `nodegroup.html`: that component then draws its template in the page's DOM, and its `.css` is added to the page instead of the component. A `<elementPrefix>-record-section` follows its section, so the whole chain from the record section down sits in the page.

A section template places its groups with `data-pass`, and leaves out HTML blocks with `data-if="rows"`. This one draws each group as a disclosure styled by the page's accordion classes:

```html
<!-- section.html -->
<div class="accordion" data-light-dom>
  <<elementPrefix>-nodegroup data-each="blocks" data-if="rows" data-field="." data-pass></<elementPrefix>-nodegroup>
</div>

<!-- nodegroup.html -->
<details class="accordion-item" open data-light-dom>
  <summary class="accordion-button"><h3 data-field="title"></h3></summary>
  <div class="accordion-body">
    <div data-each="rows">
      <div data-each="items">
        <strong data-if="label" data-field="label"></strong>
        <div data-each="values" data-markdown="text"></div>
      </div>
    </div>
  </div>
</details>
```

A group's data is `title`, `icon` and `rows`, each row `{ items }`; an item is a field (`label`, `values`), a text (`values`) or an HTML block (`html`). The light-DOM template takes on the page's ids, so give it none that repeat. The structure styles (focus outline, screen-reader-only text) do not apply there; the theme supplies them.

The page chrome takes the same route. This `site-header.html` draws the banner with the page's own header classes; the data is `name`, `href`, `logo` (`src`, `alt`), `links` and `navLabel`:

```html
<!-- site-header.html -->
<header class="masthead" data-light-dom>
  <a class="masthead__home" data-field="href" data-attr="href"><span data-field="name"></span></a>
  <nav data-field="navLabel" data-attr="aria-label">
    <a data-each="links" data-field="url" data-attr="href"><span data-field="label"></span></a>
  </nav>
</header>
```

## Add a new presentational component

A `.html` whose name has no default component becomes the element `<elementPrefix>-<name>`. It renders only your markup, bound from the element's `data`. A `.css` with no matching default component and no `.html` fails the build, because it would do nothing.

## Adding a field to the card

A card field set in `site.yaml` reaches the card with no code. To show a `status` on each place card:

1. In `site.yaml`, under `graphs.Place`, add `status: classification_label` to `fields` and `status` to `card` (see [Define how a model is searched](howto-define-search.md)). The build writes it to each record's meta and lists it in the manifest under `models.<graphid>.card`.
2. In `<projectFolder>/components/result-card.html`, bind it: `<p data-if="status" data-field="status"></p>`.
3. Build with `buildUi({siteDir, outDir, manifest})`, passing the path to the build manifest. The build fails if `result-card.html` binds a name that is neither a standard card field (`title`, `url`, `excerpt`, `thumbnailUrl`, `thumbnailAltText`, `slug`, `location`) nor in any model's card schema. A misspelling such as `stauts` is reported with the file and the closest valid name, `status`.

Only `result-card.html` is checked this way. The fields of a new component are not known to the build.

## Precedence

| What | Lookup order |
|---|---|
| Component markup | the page's `<template data-<slug>="<name>">`, then default markup |
| Component design | the `<style>` in that template, added after the default design |
| New component | a template whose name has no default defines `<elementPrefix>-<name>` on load |

## How it gets into the page

Each component file becomes one `<template data-<slug>="<name>">` holding the `.css` in a leading `<style>` and then the `.html`. A file containing `</template>` is refused.

- **Hugo sites** need nothing extra: the components bundle partial emits the templates from `<projectFolder>/components/` before its script, on every page that registers components. No ui-build step is needed for this.
- **Other sites** run `buildUi({siteDir, outDir})` from the ui-build package, which writes `<outDir>/<slug>-templates.html` to paste or include in the page.

The components script, `<outDir>/<slug>-components-<hash>.js`, holds only the components you list. Its name changes with its content, so do not type it: mark the place in your page and `build` writes the tags there, with each file's `integrity`, every time it runs:

```html
<head>
  <!-- <slug> theme components --><!-- /<slug> -->
</head>
```

The names inside the first comment are the files to link, in order: `components`, `theme`, `chrome`, a page type (`map`, `asset`, `asset-list`, `graph-detail`), `csp-actions`, `pagefind-wasm-fallback` and `maplibre-gl`. `build` fills every such pair in the `.html` files under its `--out` folder, linking each file relative to the page, and replaces what it wrote last time. `<outDir>/<slug>-files.json` lists the same files for a site that writes its pages some other way. To ship only some of the default components, list them in `site.yaml` as `components: [result-card]` (`init` writes `components: "*"`). `"*"` or no `components` ships every default component, and an unknown name fails the build and lists the valid ones. A site's cost is its own files. The bundle is about 28 KB gzipped.

## Content Security Policy

The card does not render the template's `<style>` element, which a strict `style-src` blocks. It reads the text into a constructable stylesheet and adopts it inside the card, which the policy allows. A script inside a template stays inert.

The spike serves the page under `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:`, with no `'unsafe-inline'` or `'unsafe-eval'`. For each browser it checks that the markup renders, that the template's style applies, and that no `securitypolicyviolation` event fires. A second page loads an inline script to prove the policy is enforced. Chromium was run locally; Firefox and WebKit run in CI, where a missing browser fails the test instead of skipping it.
