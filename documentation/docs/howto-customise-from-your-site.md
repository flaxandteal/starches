# Customise {{ product }} from your site

Change a site in the lightest layer that does the job. Go down a layer only when the one above cannot.

1. **Config.** Settings in `site.json` (or the Hugo params) cover most sites: components, theme, map options and features.
2. **`site.ts`.** Your own code, for what config cannot say.
3. **Component templates.** Files under `<projectFolder>/components/` replace a component's markup. See [Customise a component](howto-customise-a-component.md).
4. **Whole-file override.** Replace a Hugo partial or layout outright. This is the last resort: you take over keeping it in step with every release.

## site.ts

If `<projectFolder>/site.ts` exists it is bundled into every page's components bundle, on the Hugo route and the CLI route. It runs before the components and the map start, so whatever it provides is in place first.

A Hugo site needs the project-folder mount that `init` prints (`<projectFolder>` to `assets/<projectFolder>`). `init` writes a commented example `site.ts` that registers nothing.

```ts
import { siteInstance } from '@<scope>/core';
import { mapRegistry } from '@<scope>/map';

const site = siteInstance();

site.provide('site-greeting', 'Welcome');
site.on('select', (detail) => console.log('selected', detail));
mapRegistry(site).extend('basemap-loader', myLoader);
```

## What you may use

Only the public API:

- `siteInstance()` from `@<scope>/core`, with `provide`, `get`, `on` and `emit`;
- the map registry, from `@<scope>/map`.

Importing anything else from `@<scope>/*` (internal paths such as `@<scope>/components/src/...`) is unsupported and can break in any release.

## Guard rules

- **Bundled, never inline.** `site.ts` is part of the components bundle, so a strict content security policy (no inline script, no `unsafe-eval`) still holds.
- **Errors are contained.** If `site.ts` throws, the error is emitted as an `error` event on the site instance and the page keeps working. Listen with `siteInstance().on('error', ...)`.
- **`provide` is first-wins.** Because `site.ts` runs first, a value you provide takes the place of the default.
