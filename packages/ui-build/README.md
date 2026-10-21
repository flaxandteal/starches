# ui-build

Build step that bundles the shipped components and turns a site's component files into page templates.

```sh
npm run build -w packages/ui-build
npm test -w packages/ui-build
```

- `buildUi({siteDir, outDir})` writes `<outDir>/<slug>-components.js` (the same for every site) and `<outDir>/<slug>-templates.html`, one `<template data-<slug>="<name>">` per `<siteDir>/<projectFolder>/components/*.html|.css`, with the `.css` in a leading `<style>`. It returns `{file, templates, overrides}`.
- A file containing `</template>` is refused. A `.css` with no `.html` and no default component of that name is an error.
- The CSP spike (`test/csp.spike.test.ts`) loads the page under the strictest policy we ship in chromium, firefox and webkit. A missing browser skips its case unless `CI` is set.

See `documentation/docs/howto-customise-a-component.md`.
