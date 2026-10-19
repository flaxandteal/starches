# components

Web components for the search UI, and the plain-HTML binding they share.

```sh
npm run build -w packages/components
npm test -w packages/components
```

- `bind(root, data)` fills plain HTML from data through `data-field`, `data-attr`, `data-each`, `data-if` and `data-markdown`. See `documentation/docs/reference-binding-attributes.md`.
- `registerOverride(name, {html, css, href})` replaces a component's markup and design. Without a registered entry a component uses a `<template data-<slug>="<name>">` in the page. Overrides are never fetched.
- `define(name, ctor)` and `definePlain(name)` register elements as `<elementPrefix>-<name>`.
- `ResultCard` is the first component. `defaultComponents` lists the names that ship a default.

The structure stylesheet (focus-visible, screen-reader-only text, reduced motion) is always applied; an override replaces only the design.
