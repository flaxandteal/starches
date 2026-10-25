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

## Swap what the popup and the cards show

A site can change the data behind a map popup or a result card without copying a core file. Provide a function under the point's name in `site.ts`; core looks it up first and uses its own default when there is none. Replace the default, or call it and add to its answer:

```ts
import { siteInstance } from '@<scope>/core';
import { defaultPopupFields } from '@<scope>/map';
import { defaultCardData } from '@<scope>/pagefind';

const site = siteInstance();

site.provide('popupFields', async (host, props) => ({
  ...(await defaultPopupFields(host, props)),
  heritageId: props.registerId,
}));

site.provide('cardData', async (card, searchQuery) => ({
  ...(await defaultCardData(card, searchQuery)),
  heritageId: card.registerId,
}));
```

Both return data, never HTML. The popup template and the result card template show text as text, and markdown (the popup description) is sanitised, so markup in a returned value cannot run. An extra field appears when your component template binds it, for example `data-field="heritageId"`. A function that throws is reported as an `error` event and the default is used instead.

A `result-card.html` that binds a name core does not know produces a build warning naming the field; the build carries on, so a field from `cardData` is fine.

| Point | Called with | Returns | Default |
|---|---|---|---|
| `popupFields` | `(host, props)`: the map host and the marker's properties | `{ title, description, url, ...extra }` for the popup and the map's list of places | `defaultPopupFields` from `@<scope>/map` |
| `cardData` | `(card, searchQuery)`: the record's card from the card store (its fields are the model's `card` fields) and the function that adds search context to a link | the fields the result card binds | `defaultCardData` from `@<scope>/pagefind` |

## Format a value with your own handler

A page template field written `as <name>`, where the name is not built in (`date`, `link`, `markdown`, `coordinates`), is shown through a handler your site provides as `format:<name>`:

```ts
import { siteInstance } from '@<scope>/core';

const site = siteInstance();

site.provide('format:status_badge', async (value, tile) =>
  tile.heritage_status_date ? `${value} (since ${tile.heritage_status_date})` : value);
```

The handler is called with the value's text and the values of every field of its tile, keyed by alias. It returns text, which is shown as text, never HTML. A missing handler, or one that throws, shows the raw value and emits an `error` event.

## What you may use

Only the public API:

- `siteInstance()` from `@<scope>/core`, with `provide`, `get`, `on` and `emit`;
- the map registry, `defaultPopupFields` from `@<scope>/map` and `defaultCardData` from `@<scope>/pagefind`.

Importing anything else from `@<scope>/*` (internal paths such as `@<scope>/components/src/...`) is unsupported and can break in any release.

## Guard rules

- **Bundled, never inline.** `site.ts` is part of the components bundle, so a strict content security policy (no inline script, no `unsafe-eval`) still holds.
- **Errors are contained.** If `site.ts` throws, the error is emitted as an `error` event on the site instance and the page keeps working. Listen with `siteInstance().on('error', ...)`.
- **`provide` is first-wins.** Because `site.ts` runs first, a value you provide takes the place of the default.
