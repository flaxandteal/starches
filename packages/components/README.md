# components

Web components for the search UI, and the plain-HTML binding they share.

```sh
npm run build -w packages/components
npm test -w packages/components
```

- `bind(root, data)` fills plain HTML from data through `data-field`, `data-attr`, `data-each`, `data-if` and `data-markdown`. See `documentation/docs/reference-binding-attributes.md`.
- A site customises a component with one `<template data-<slug>="<name>">` in the page: its markup (bound with `data-field`) and an optional `<style>`. The card renders that instead of its default. The style is read once into a constructable stylesheet and adopted inside the card, so it is scoped to the card and passes a strict `style-src`.
- A template whose name has no component defines `<elementPrefix>-<name>` on load (`definePageComponents()`), rendering only that layout.
- `ResultCard` is plain Lit (`static styles`, `static properties`, `render()`). Its default markup exposes `part="card"`, `title`, `image` and `excerpt` for `::part()`, and reads the `--<cssPrefix>-card-gap` token. `defaultComponents` lists the names that ship a default.

The structure styles (focus-visible, screen-reader-only text, reduced motion) always apply, with or without a page template.
