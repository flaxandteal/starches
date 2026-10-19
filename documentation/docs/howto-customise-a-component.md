# Customise a component

Drop plain files into your site and the build bundles them. No other change is needed.

## Folder layout

```
<site>/
  <projectFolder>/
    components/
      result-card.html     replaces the card's markup
      result-card.css      replaces the card's design
      opening-hours.html   a new component (optional .css beside it)
```

`<projectFolder>` is the brand's project folder (see [How the name is set](explanation-naming.md)). The component name is the file's basename. It must be lowercase letters, digits and hyphens, starting with a letter; anything else fails the build and names the file.

## Replace a component's markup and design

Write the markup with the [binding attributes](reference-binding-attributes.md), and put the look in the `.css`. Either file can be given alone. The structure stylesheet (focus outline, screen-reader-only text, reduced motion) always applies and is never replaced.

## Add a new presentational component

A `.html` whose name has no default component becomes the element `<elementPrefix>-<name>`. It renders only your markup, bound from the element's `data`. A `.css` with no matching default component and no `.html` fails the build, because it would do nothing.

## Adding a field to the card

A field defined in the search definition reaches the card with no code. To show a `status` on each place card:

1. In `<projectFolder>/search/place.yaml`, add `status: classification_label` under `card`. The build writes it to each record's meta and lists it in the manifest under `models.<graphid>.card`.
2. In `<projectFolder>/components/result-card.html`, bind it: `<p data-if="status" data-field="status"></p>`.
3. Build with `buildUi({siteDir, outDir, manifest})`, passing the path to the build manifest. The build fails if `result-card.html` binds a name that is neither a standard card field (`title`, `url`, `excerpt`, `thumbnailUrl`, `thumbnailAltText`, `slug`, `location`) nor in any model's card schema. A misspelling such as `stauts` is reported with the file and the closest valid name, `status`.

Only `result-card.html` is checked this way. The fields of a new component are not known to the build.

## Precedence

| What | Lookup order |
|---|---|
| Component markup | `components/<name>.html`, then default markup |
| Component design | `components/<name>.css`, then default design |
| New component | `components/<new-name>.html` (and `.css`) with no default, registered as `<elementPrefix>-<new-name>` |

A page with no build step can still put `<template data-<slug>="<name>">` in its HTML. A file from the build wins over such a template.

## How it is built

`buildUi({siteDir, outDir})` from the ui-build package bundles the components and your files into one ES module, `<outDir>/<slug>-components.js`. Load it with `<script type="module" src>`. Overrides are strings inside the bundle, registered when it loads, and are never fetched. The fixture bundle is about 27 KB gzipped.

## Content Security Policy results

The spike serves the bundle under the strictest policy we ship: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:`, with no `'unsafe-inline'` or `'unsafe-eval'`. For each browser it checks that the markup renders, that the stylesheet applies, and that no `securitypolicyviolation` event fires. A fourth check loads an inline script to prove the policy is enforced.

| Mechanism | Chromium | Firefox | WebKit |
|---|---|---|---|
| Registered override markup (bundle) | pass | run in CI | run in CI |
| Override stylesheet through `adoptedStyleSheets` | pass | run in CI | run in CI |
| Stylesheet `href` through the `<link>` fallback | pass | run in CI | run in CI |
| `<template data-<slug>>` in the page | pass | run in CI | run in CI |

Chromium was run locally. Firefox and WebKit are installed only in CI, where a missing browser fails the test instead of skipping it; update this table from the first CI run.
