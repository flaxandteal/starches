# Theme a site

There is one built-in look, `default`. A site changes it with its own design tokens: colour or space overrides in its config. `build` checks the result for contrast and writes `<slug>-theme.css`; the page links it.

## Start from the default look

A new site already has a finished look: the `default` theme, built for the map with search and checked against WCAG AA (see [the default look](explanation-tokens.md#the-default-look)). Make it your own in this order, and stop at the first step that is enough:

1. **Change tokens.** Override a few semantic tokens in `site.yaml` (below): the header band (`color.chrome.background`, `color.chrome.accent`), the action colour (`color.action.primary`, `color.action.primary-hover`), the link colour and the fonts. The kit components read them, and `build` checks contrast for you.
2. **Override a component.** Replace one component's markup or CSS with files in `<projectFolder>/components/` (see [Customise a component](howto-customise-a-component.md)).
3. **Rebuild a page.** Write your own Hugo layout for the page, placing the components you need.

## Link the theme

In `site.yaml`:

```yaml
theme:
  name: default
```

`default` is the only built-in theme, and the build uses it whether or not `theme` is set. The page partials always link the stylesheet (see below). A name that is not a theme fails the build and suggests the nearest one.

A site with a look of its own (a state or organisation design system) keeps its colours as `theme.tokens` in its own config, not as a built-in theme.

## Change two colours

Add `tokens` under `theme` in `theme.yaml` (or `site.yaml`), holding [design tokens](reference-tokens.md) in the DTCG format, written as YAML. The older `<projectFolder>/theme/tokens.json` still works, with a warning:

```yaml
theme:
  tokens:
    color:
      text:
        link: { $type: color, $value: "#aa0000" }
        link-hover: { $type: color, $value: "#7a0000" }
```

In an override, `$type` is optional: the type comes from the default token. A bare value works too, so this is the same as the block above:

```yaml
theme:
  tokens:
    color:
      text:
        link: "#aa0000"
        link-hover: { $value: "#7a0000" }
```

A `$type` that is given must still match the default token's type.

Only semantic tokens (the ones the reference lists as `semantic`) can be overridden. A primitive or component token fails the build, because a site that edits primitives breaks the tier rule and the contrast proof. A token name that does not exist fails too, with a suggestion:

```
color.txt.default is not a token; did you mean color.text.default?
```

## Contrast

Every pair of text and background the theme declares must still meet WCAG AA. If an override breaks one, the build stops and names the pair and the ratio:

```
theme default: color.text.default #949494 on color.surface.default #f7f9f8 is 2.86:1, needs 4.5:1
```

Darken the text colour (or lighten the background) until the ratio reaches the number shown, then build again.

## Link the stylesheet

`build` writes `<slug>-theme-<hash>.css` next to the components bundle; the hash changes with its content. In Hugo, the `theme.html` partial outputs the `<link rel="stylesheet">` for it, with its `integrity`, through `built-file.html` (see [Customization](customization.md#what-a-page-partial-loads)). It is a stylesheet link, not an inline style, so a strict content security policy allows it.

The map, asset and asset list partials link it themselves, once per page and whatever the site config says, so a Hugo theme with its own `<head>` needs nothing added there. The `baseof.html` that `init` writes links it too, through `theme-link.html`. The map, asset, asset list and graph partials also link `asset-theme.css`: the title banner, breadcrumbs, buttons, spacing and tabs, drawn from the theme's tokens. It needs no setting; a site changes it by changing its tokens.

## A theme with its own page CSS

A Hugo theme that lays out the page itself (QLD) can use the base partials as they are:

- link its own stylesheet from its own templates: the base partials no longer link a GOV.UK-style `cleangov.css`, and their look comes from the tokens alone;
- set `map.searchPartial` to a partial of its own to draw the search box, filters, result count and help button, keeping the ids `search`, `result-count` and `help-toggle`;
- set `map.bottomSheet: true` if it loads Bootstrap, to show a marker's popup in a bottom sheet on touch screens;
- give the help text with `<slug>_help_content` in its `i18n/en.yaml`, and empty `<slug>_search_prompt` and `<slug>_search_result_actions` to drop the prompt under the search box.

Spacing around the map row and inside the search column belongs in the theme's CSS.
