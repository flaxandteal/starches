# ui-build

Build step that bundles a site's component overrides with the shipped components.

```sh
npm run build -w packages/ui-build
npm test -w packages/ui-build
```

- `buildUi({siteDir, outDir})` finds `<siteDir>/<projectFolder>/components/*.html|.css`, registers each file as an override with `registerOverride`, and writes one minified ES module, `<outDir>/<slug>-components.js`. It returns `{file, overrides}`.
- A `.html` with no default component becomes a new `<elementPrefix>-<name>` element. A `.css` with no component to style is an error.
- The CSP spike (`test/csp.spike.test.ts`) loads the bundle under the strictest policy we ship in chromium, firefox and webkit. A missing browser skips its case unless `CI` is set.

See `documentation/docs/howto-customise-a-component.md`.
