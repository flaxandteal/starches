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

There is one built-in theme, `default`. A site changes the look with its own `theme.tokens`: semantic overrides on the default, held in the site's config (see [how to theme a site](howto-theme-a-site.md)). An override value is a literal or an alias to a primitive token. An override that names a primitive or a component token, or a semantic token the default does not have, fails the build.

The build resolves the default plus the site's overrides in full and writes one complete CSS file, so a page loads exactly one theme file.

## Contrast

`packages/tokens/src/contrast-pairs.json` declares the pairs to check, as `[foreground, background, minimum]` token paths. The build measures each pair for the theme and fails with one line per pair under its minimum, naming both tokens, both values and the ratio:

```
theme grey: color.text.muted #999999 on color.surface.default #ffffff is 2.84:1, needs 4.5:1
```

Text pairs need 4.5:1, and focus, border and status colours need 3:1 (WCAG 2.2 AA, success criteria 1.4.3 and 1.4.11). The focus pair is the focus fill (`color.focus.ring`) against its outline (`color.focus.outline`), not the fill against the page. A colour in a pair must be opaque, because a ratio over an unknown backdrop means nothing. The ratios are in the [token reference](reference-tokens.md#themes-and-contrast).

## Building

`npm run build:tokens` writes `packages/tokens/dist/default.css` and `tokens.json`: the default tokens and their contrast results. `buildTokens()` returns the same without writing, and is what tests and the reference generator call.

## The default look

The default theme is the look a site gets before it changes anything. It is built for the main view, the map with search: a calm page that lets the map and its markers carry the colour.

- **Colour.** A deep loch teal for the page chrome and actions, on a near-white page with pale grey-green panels and white cards. One warm accent, flax, draws the rule under the header and above the footer and fills the focus ring. Map markers are madder red, the one strong colour on the map, so a found place is easy to pick out on a pale basemap.
- **Type.** Serif throughout. Headings use a book serif stack (Iowan Old Style, Palatino, P052, Georgia), which suits record titles and place names. Body text uses a sturdier screen serif (Charter, Sitka Text, Cambria, Noto Serif, Georgia), with a little more line height than a sans would need. The tokens name system fonts and bundle none, so no font is downloaded. The size scale is the classic 14, 16, 21, 24, 36 and 44 pixel steps (`font.size.sm` to `font.size.xxxl`).
- **Focus.** A 3px ring width (`focus.ring-width`), an ink outline (`color.focus.outline`) and a flax fill (`color.focus.ring`). Drawn as the outline inside a flax halo, the ring shows on the light page and on the dark header alike.
- **Shape.** A small 4px radius on controls and a 12px one on the map and cards (`radius.large`), hairline dividers, and a 4px accent rule where something needs weight (the header and footer rule, the page header's left edge, the active tab).

### Page chrome tokens

The kit components read these component tokens. Each colour is checked against its background in `contrast-pairs.json`.

| Group | Tokens | Default |
|---|---|---|
| `header.*` | `background`, `text`, `link`, `border`, `border-width`, `padding`, `lower.background`, `lower.text` | Deep teal top row, white text, mint links, flax rule; the second row (register heading and search) on the pale panel |
| `footer.*` | the same as `header.*` | The same band as the header, with more padding |
| `breadcrumb.*` | `text`, `link`, `separator`, `gap` | Muted text, link colour, slate separator |
| `page-header.*` | `background`, `text`, `lead`, `border`, `border-width`, `padding`, `padding-inline` | Pale panel with a teal left rule |
| `tabs.*` | `tab.text`, `tab.background`, `tab.border`, `active.text`, `active.background`, `indicator.color`, `indicator.width`, `gap` | Link-coloured tabs; the active one on the pale panel with a teal bar |
| `accordion.*` | `summary.background`, `summary.text`, `border`, `icon`, `padding` | Pale summary row, slate border, teal icon |
| `media.*` | `caption.text`, `caption.background`, `overlay.background`, `overlay.text`, `backdrop.background`, `backdrop.text` | Muted captions; near-black overlay badge and image viewer backdrop |
| `button.*` | `primary.background`, `primary.hover`, `primary.text`, `secondary.background`, `secondary.text`, `secondary.border`, `radius`, `padding-block`, `padding-inline` | Solid teal primary; outlined teal secondary |

They alias semantic tokens a site can override: `color.chrome.*` (the header and footer band), `color.action.*` (buttons, the active tab), `color.overlay.*` (media overlays), `color.border.control` (borders that mark a control), and `stroke.*` (rule widths).

## Where the default values come from

The palette starts from Flax & Teal's teal and flax, deepened so that every pair reaches WCAG AA. Values not listed are a starting scale.

| Token | Value | Used for |
|---|---|---|
| `brand.ink` | `#1d2a29` | text, focus outline |
| `brand.night` | `#0f1c1b` | media overlay and backdrop |
| `brand.deep` | `#132e31` | header and footer band |
| `brand.teal` | `#24575c` | link, primary action, strong border, info |
| `brand.teal-dark` | `#183f43` | link hover, primary action hover |
| `brand.teal-muted` | `#4f6461` | muted text |
| `brand.slate` | `#6b807c` | control borders, breadcrumb separator |
| `brand.paper` | `#f7f9f8` | page surface |
| `brand.mist` | `#ebf0ee` | raised surface |
| `brand.mint` | `#d2ddd9` | default border, header and footer links |
| `brand.white` | `#ffffff` | cards (`color.surface.card`) |
| `brand.flax` | `#e5c869` | focus fill, header and footer rule |
| `brand.madder` | `#a8362c` | map markers |
| `brand.purple` | `#4c2c92` | link visited (the old full-view tree grid's stylesheet, `w3c-treegrid.css`, removed in task 231) |
| `brand.red`, `brand.green`, `brand.amber` | `#b3261e`, `#2e6b4f`, `#8a5a00` | error, success, warning, chosen to reach 3:1 on the surface |
| `scale.width.page` | `1140px` | the old base stylesheet's page width (`cleangov.css`, removed in task 207) |
| `card.gap` | `space.sm` (`0.5rem`) | `packages/components/src/styles/card.ts` |

The map values. Most are the fallback the map uses when the variable is not set (the fallbacks live in `packages/map/src/layers/paint.ts`); where the default look differs, the Source column gives the fallback it replaces:

| Token | Value | Source |
|---|---|---|
| `map.register.circle-color` | `#888888` | `assets/map.ts:395` |
| `map.register.circle-radius` | `6` | `assets/map.ts:396` |
| `map.register.stroke-width` | `10` | `assets/map.ts:397` |
| `map.register.stroke-color` | `rgba(0, 0, 0, 0)` | `assets/map.ts:398` |
| `map.boundary.fill-color` | `#888888` | `assets/map.ts:805` |
| `map.boundary.fill-opacity` | `0.4` | `assets/map.ts:806` |
| `map.asset-flat.circle-color` | `#a8362c` | madder; was `#ff8888`, `assets/map.ts:817` |
| `map.asset-flat.circle-radius` | `9` | was `12`, `assets/map.ts:818` |
| `map.asset-flat.stroke-width` | `2` | was `1`, `assets/map.ts:819` |
| `map.asset-flat.stroke-color` | `#ffffff` | `assets/map.ts:820` |
| `map.asset.text-offset-x` | `0` | `assets/map.ts:838` |
| `map.asset.text-offset-y` | `1.25` | `assets/map.ts:838` |
| `map.draw.color` | `#24575c` | teal; was `#09549f`, `assets/map.ts:660` |
| `map.draw.fill-opacity` | `0.1` | `assets/map.ts:661` |
| `map.draw.line-width` | `2` | `assets/map.ts:662` |
| `map.draw.midpoint-radius` | `3` | `assets/map.ts:663` |
| `map.draw.vertex-radius` | `3` | `assets/map.ts:664` |
| `map.draw.vertex-stroke-radius` | `5` | `assets/map.ts:665` |
| `map.draw.vertex-stroke-color` | `#ffffff` | `assets/map.ts:666` |
| `map.marker.color` | `#a8362c` | madder; was `#09549f`, `packages/map/src/layers/icons.ts:21` |
| `map.marker.icon-color` | `#ffffff` | `packages/map/src/layers/icons.ts:22` |
| `map.marker.selected-color` | `#ffffff` | `packages/map/src/layers/icons.ts:23` |
| `map.marker.selected-icon-color` | `#a8362c` | madder; was `#09549f`, `assets/map-icons.ts:24` |
| `map.marker.pulse-color` | `#a8362c` | madder; was `#09549f` |
| `map.cluster.circle-color` | `#24575c` | teal; was `#09549f` |
