# Theme a site

A site picks a built-in theme in its config and adjusts it with one file of colour or space overrides. `build` checks the result for contrast and writes `<slug>-theme.css`; the page links it.

## Pick a theme

In the site config (`<projectFolder>/site.json`, or `params.<slug>` in Hugo):

```json
{ "theme": { "name": "public-sector" } }
```

The built-in themes are `default` and `public-sector`. Leave `theme` out for `default`. A name that is not a theme fails the build and suggests the nearest one.

## Change two colours

Add `<projectFolder>/theme/tokens.json`, holding [design tokens](reference-tokens.md) in the DTCG format:

```json
{
  "color": {
    "text": {
      "link": { "$type": "color", "$value": "#aa0000" },
      "link-hover": { "$type": "color", "$value": "#7a0000" }
    }
  }
}
```

Only semantic tokens (the ones the reference lists as `semantic`) can be overridden. A primitive or component token fails the build, because a site that edits primitives breaks the tier rule and the contrast proof. A token name that does not exist fails too, with a suggestion:

```
color.txt.default is not a token; did you mean color.text.default?
```

## Contrast

Every pair of text and background the theme declares must still meet WCAG AA. If an override breaks one, the build stops and names the pair and the ratio:

```
theme default: color.text.default #949494 on color.surface.default #f1f7f5 is 2.79:1, needs 4.5:1
```

Darken the text colour (or lighten the background) until the ratio reaches the number shown, then build again.

## Link the stylesheet

`build` writes `<slug>-theme.css` next to the components bundle. In Hugo, the `theme.html` partial outputs the `<link rel="stylesheet">` for it. It is a stylesheet link, not an inline style, so a strict content security policy allows it.
