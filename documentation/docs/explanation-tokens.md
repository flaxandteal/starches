# How design tokens work

The default look is a set of design tokens: named values for colour, space, type and the map. They are written once as [DTCG](https://www.designtokens.org/) JSON and built into CSS custom properties. The full list is in the [token reference](reference-tokens.md).

## The three tiers

| Tier | File | Holds | May alias |
|---|---|---|---|
| Primitive | `primitive.json` | Literal values: a hex colour, a length | nothing |
| Semantic | `semantic.json` | What a value means: `color.text.default` | primitive tokens |
| Component | `component.json` | What one component reads: `card.gap` | semantic tokens |

The build enforces this. A broken alias, an alias cycle, or a token that aliases the wrong tier fails the build and names the token path.

An alias is written `"{color.text.default}"` in the JSON and emitted as a `var()` reference, so a token that points at another follows it.

## Which tier a site overrides

Override a **semantic** token. Every component token that points at it changes with it: setting `color.border.default` changes the border of every component that reads it. Override a component token only to change one component, and a primitive only to change a raw value that many semantic tokens share.

## Names

`color.text.default` becomes `--{{ product_slug }}-color-text-default`: the CSS prefix from the brand, then the path with dots turned to dashes. The build fails if two paths give the same property name.

The map reads 23 variables. Each has three tokens: a primitive (`map-raw.*`) holding the value, a semantic token (`map-default.*`) aliasing it, and the component token (`map.*`) the map reads, for example `--{{ product_slug }}-map-register-circle-color`. Numbers that are not lengths (opacity, radius in MapLibre pixels, text offset in ems) are `number` tokens.

## Themes

A theme is a set of semantic overrides on the default, in `packages/tokens/src/<theme>/semantic.json`. A theme value is a literal or an alias to a primitive token. A theme file that holds a primitive or a component token, or a semantic token the default does not have, fails the build.

The build resolves each theme in full and writes one complete CSS file for it, so a page loads exactly one theme file. Four ship: `default` (Flax & Teal); `public-sector`, which uses the colour palette published by GOV.UK Frontend (MIT licence) and does not use the GOV.UK name, crown or Transport font, which are restricted to central government services; `qld`; and `fira`.

`qld` takes its colours from the Queensland theme's `static/css/theme.css`: the light-mode text, link, background, border, focus and action values. `fira` takes its colours from the Fira site's `static/css/cleangov.css` and `custom.css` (page background, headings, links, panel borders), with the GOV.UK focus pair because that site sets none of its own. Both are read-only copies of values; neither source repo is changed. Dark mode is not carried by either. Roles the source has no colour for (warning and error for both, success for `fira`) keep the default theme's value.

Every value that differs from its source: none. All 13 contrast pairs pass for both themes with the source colours as they are, so no substitution was needed.

## Contrast

`packages/tokens/src/contrast-pairs.json` declares the pairs to check, as `[foreground, background, minimum]` token paths. The build measures each pair for every theme and fails with one line per pair under its minimum, naming both tokens, both values and the ratio:

```
theme grey: color.text.muted #999999 on color.surface.default #ffffff is 2.84:1, needs 4.5:1
```

Text pairs need 4.5:1, and focus, border and status colours need 3:1 (WCAG 2.2 AA, success criteria 1.4.3 and 1.4.11). The focus pair is the focus fill (`color.focus.ring`) against its outline (`color.focus.outline`), not the fill against the page. A colour in a pair must be opaque, because a ratio over an unknown backdrop means nothing. The ratios are in the [token reference](reference-tokens.md#themes-and-contrast).

## Building

`npm run build:tokens` writes `packages/tokens/dist/<theme>.css` for every theme, and `tokens.json`: the default tokens, and each theme's contrast results. `buildTokens()` returns the same without writing, and is what tests and the reference generator call.

## Where the default values come from

The default theme uses the Flax & Teal palette from flaxandteal.co.uk. The font stack names Kumbh Sans, which the site loads; the tokens do not bundle it. Where nothing says otherwise, a value is a starting value.

| Token | Value | Source |
|---|---|---|
| `brand.ink` (text, focus outline) | `#292929` | Flax & Teal palette |
| `brand.teal-muted` (muted text) | `#5a6d70` | Flax & Teal palette |
| `brand.teal` (link, strong border, inverse surface, info) | `#334b4e` | Flax & Teal palette |
| `brand.teal-dark` (link hover) | `#1f3133` | Flax & Teal palette |
| `brand.mist` (surface) | `#f1f7f5` | Flax & Teal palette |
| `brand.mint` (raised surface, border) | `#cfe6e1` | Flax & Teal palette |
| `brand.flax` (focus fill) | `#d9c78e` | Flax & Teal palette |
| `brand.purple` (link visited) | `#4c2c92` | `adapters/hugo/static/css/w3c-treegrid.css:73` |
| `brand.red`, `brand.green`, `brand.amber` (error, success, warning) | `#b3261e`, `#2e6b4f`, `#8a5a00` | chosen to reach 3:1 on the surface |
| `typeface.sans`, `typeface.heading` | `"Kumbh Sans", sans-serif` | Flax & Teal site font |
| `scale.radius.base` | `4px` | `custom.css:8` |
| `scale.stroke.focus` | `2px` | `w3c-treegrid.css:83` |
| `scale.width.page` | `1140px` | `adapters/hugo/static/css/cleangov.css:3` |
| `scale.width.aside` | `20rem` | none today; a starting value for the aside area |
| space, font size, line height | rem scale | none today; a starting scale |
| `card.gap` | `space.sm` (`0.5rem`) | `packages/components/src/styles.ts:23` |

The map values, each the fallback the map uses when the variable is not set. The fallbacks now live in `packages/map/src/paint.ts`; a source in `assets/map.ts` is the line the value came from in the old map page script, which is gone.

| Token | Value | Source |
|---|---|---|
| `map.register.circle-color` | `#888888` | `assets/map.ts:395` |
| `map.register.circle-radius` | `6` | `assets/map.ts:396` |
| `map.register.stroke-width` | `10` | `assets/map.ts:397` |
| `map.register.stroke-color` | `rgba(0, 0, 0, 0)` | `assets/map.ts:398` |
| `map.boundary.fill-color` | `#888888` | `assets/map.ts:805` |
| `map.boundary.fill-opacity` | `0.4` | `assets/map.ts:806` |
| `map.asset-flat.circle-color` | `#ff8888` | `assets/map.ts:817` |
| `map.asset-flat.circle-radius` | `12` | `assets/map.ts:818` |
| `map.asset-flat.stroke-width` | `1` | `assets/map.ts:819` |
| `map.asset-flat.stroke-color` | `#fff` | `assets/map.ts:820` |
| `map.asset.text-offset-x` | `0` | `assets/map.ts:838` |
| `map.asset.text-offset-y` | `1.25` | `assets/map.ts:838` |
| `map.draw.color` | `#09549f` | `assets/map.ts:660` |
| `map.draw.fill-opacity` | `0.1` | `assets/map.ts:661` |
| `map.draw.line-width` | `2` | `assets/map.ts:662` |
| `map.draw.midpoint-radius` | `3` | `assets/map.ts:663` |
| `map.draw.vertex-radius` | `3` | `assets/map.ts:664` |
| `map.draw.vertex-stroke-radius` | `5` | `assets/map.ts:665` |
| `map.draw.vertex-stroke-color` | `#fff` | `assets/map.ts:666` |
| `map.marker.color` | `#09549f` | `packages/map/src/icons.ts:21` |
| `map.marker.icon-color` | `#ffffff` | `packages/map/src/icons.ts:22` |
| `map.marker.selected-color` | `#ffffff` | `packages/map/src/icons.ts:23` |
| `map.marker.selected-icon-color` | `#09549f` | `assets/map-icons.ts:24` |
