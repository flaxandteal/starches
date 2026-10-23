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

## Building

`npm run build:tokens` writes `packages/tokens/dist/default.css` and `tokens.json`. `buildTokens()` returns the same two things without writing, and is what tests and the reference generator call.

## Where the default values come from

The defaults are today's unthemed look. Where the repo has no value (status colours, the focus ring colour, the font stack), a GOV.UK Design System value is used.

| Token | Value | Source |
|---|---|---|
| `palette.grey.900` (text) | `#1d1d1d` | `adapters/hugo/static/css/custom.css:54` |
| `palette.grey.700` (muted text) | `#505a5f` | `custom.css:63` |
| `palette.grey.400` (border) | `#b1b4b6` | `custom.css:25` |
| `palette.grey.600` (strong border) | `#595959` | `custom.css:138` |
| `palette.blue.700` (link) | `#0066A4` | `custom.css:128` |
| `palette.blue.900` (link hover) | `#004B7A` | `custom.css:133` |
| `palette.purple.700` (link visited) | `#4c2c92` | `adapters/hugo/static/css/w3c-treegrid.css:73` |
| `palette.sand.100` (raised surface) | `#F5F4F2` | `custom.css:39` |
| `palette.white` (surface) | `#ffffff` | `adapters/hugo/static/css/map.css` header and footer backgrounds |
| `palette.yellow.400` (focus ring) | `#ffdd00` | GOV.UK focus colour; no value in the repo |
| status colours | `#1d70b8`, `#f47738`, `#d4351c`, `#00703c` | GOV.UK palette; no value in the repo |
| `scale.radius.base` | `4px` | `custom.css:8` |
| `scale.stroke.focus` | `2px` | `w3c-treegrid.css:83` |
| `scale.width.page` | `1140px` | `adapters/hugo/static/css/cleangov.css:3` |
| `scale.width.aside` | `20rem` | none today; a starting value for the aside area |
| space, font size, line height, font stack | rem scale, system font stack | none today; a starting scale |
| `card.gap` | `space.sm` (`0.5rem`) | `packages/components/src/styles.ts:23` |

The map values, each the fallback the map uses when the variable is not set:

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
