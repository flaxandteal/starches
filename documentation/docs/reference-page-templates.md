# Page templates

A page template is a Markdown file that says which fields of an Arches model a detail page shows, and in what order. {{ product }} compiles it to a page at build time. See [decision 0008](decisions/0008-markdown-page-templates.md).

The parser checks the shape of the file only. Whether a field exists in the model is checked in a later build step.

## Frontmatter

The file starts with a frontmatter block between `---` lines.

| Key | Values | Default | Meaning |
|---|---|---|---|
| `model` | the model's name | required | Which Arches model this page is for |
| `title` | a field rule | the model's name descriptor | The page title |
| `hide-empty` | `true` or `false` | `true` | Hide empty fields and groups |
| `repeats` | `rows`, `list` or `first` | `rows` | How a group with several entries is shown |
| `icons` | `true` or `false` | `true` | Show group icons |
| `view` | `public` or `full` | `public` | Which permission view the template is for |
| `map` | `true` or `false` | `false` | Show the record map, where the record page's layout places it (see [The record map](#the-record-map)) |

Any other key is an error.

## The record map

`map: true` shows a map of the record, centred on its location with its shape drawn, where the record page's layout places `<{{ element_prefix }}-record-map>` (in the page header by default). A record with no location shows no map. `{{ cli }} init` writes `map: true` for each model that has a geometry node.

The map comes from the map package, and its look from `map.record` in site config (`style`, `zoom`, `pitch`; see the [config schema](reference-config-schema.md)). The page bundles the map only when some template sets `map: true`, so a site whose record pages have none downloads no MapLibre. If a template sets `map: true` and the map package is not installed, the build warns with the template and line, and the page renders without the map.

## Sections and groups

- `## Heading` starts a page section.
- `### Heading` starts a group inside a section. Fields and text blocks must sit under a group.
- Group settings go in braces after the heading: `### Names {icon=label repeats=list}`. A group setting overrides the frontmatter.

| Attribute | Values |
|---|---|
| `icon` | An icon name from the theme's icon set |
| `repeats` | `rows`, `list` or `first` |

Any other attribute is an error. No other heading level is allowed.

## Fields

A field is a list item written as `- Label: field rule` under a group. A line of text with only a field rule, under a group, is a text block with no label.

A field target is a node alias such as `name_value`, or a dotted path such as `names.name_value`. Use lowercase letters, digits and underscores.

A target can also be a quoted string of `{field}` placeholders, such as `"{lot}/{plan}"` or `"{start} - {end}"`. It is filled in once per tile, with each field's values joined by `, `, and it is left out where every placeholder is empty. Every placeholder must be in the same tile. These are the same placeholders as `text.index` in [Define how a model is searched](howto-define-search.md). A joined value takes no `then` or built-in `as`.

## Qualifiers

Qualifiers follow the target, each after a comma.

| Qualifier | Meaning |
|---|---|
| `where <field> is <value>` | Only values whose sibling field has this value |
| `else the first` | If nothing matches the `where`, use the first value. It must come straight after a `where` |
| `the rest` | Every value except the first |
| `the first` | The first tile's values only, whatever the group repeats |
| `all` | Every tile's values, whatever the group repeats |
| `then <property path>` | Walks properties of each value, such as `then ancestors.0` |
| `as date` | Show as a date |
| `as link` | Show as a link |
| `as markdown` | Render as Markdown |
| `as coordinates` | Show a point as `lat, lng` to 8 decimal places |
| `as <name>` | Show the text your site's `format:<name>` handler returns. See [Customise from your site](howto-customise-from-your-site.md#format-a-value-with-your-own-handler) |
| `label from <field>` | Label each value with another field of the same tile, such as `actor, label from role_type`. The written label is used where that field is empty |

The builder warns once per page for each `as <name>` that is not built in, naming the handler, so a typo shows. It is a warning, not an error, because the handler comes from `site.ts`.

Each qualifier can appear once, and a field takes `the first` or `all`, not both. The same rules, with `the first` as the default, set what the builder indexes: see [Define how a model is searched](howto-define-search.md).

## HTML

HTML can sit anywhere. The page sanitises it with DOMPurify before showing it, so plain markup such as `<p>`, `<a>` or `<img>` comes through, but scripts, styles and custom elements are removed: a component such as `<{{ element_prefix }}-map>` placed here never reaches the page. To show the record map, set `map: true` in the frontmatter instead.

## Example

```markdown
---
model: Heritage Asset
title: monument_name, where monument_name_use_type is Primary, else the first
map: true
---

## Overview

### Names {icon=label repeats=list}
- Place Name: monument_name, where monument_name_use_type is Primary, else the first
- Alternative Name: monument_name, the rest

### Summary {icon=description}
description, where description_type is Summary
```

## How fields are found

A field is an alias from the model, such as `street`, or a dotted path from the model's top, such as `addresses.street`. Each step of a dotted path must sit directly under the one before, so `names.street` is an error. Use a path when two nodes share an alias.

Where a field sits under a repeating node, {{ product }} adds the rows for you. Write `street`, not a loop. A list field (a concept list, a resource list or a domain value list) is shown as one list, not one row per value.

A group whose fields all sit under the same repeating node shows once for each entry of that node. `repeats` on the group or in the frontmatter decides how entries are shown.

`where` looks at a value in the same entry as the field. `name_value, where name_use_type is Primary` is accepted because both are in the `names` entry. A `where` field in a different node group is an error, because it would belong to a different entry.

| Message | Cause |
|---|---|
| `Unknown field "monument_nmae" (line 12). Did you mean monument_name?` | The alias is not in the model; the closest alias is suggested |
| `Field "street" is not under "names" in "names.street"` | A step of a dotted path is not a child of the step before |
| `"where street" must be in the same tile as "name_value"` | The `where` field is in a different node group |
| `The page is for model "Person" but the graph is "Place"` | The frontmatter `model` is not the graph's name |

Warnings do not stop the build:

| Message | Cause |
|---|---|
| `Group "Details" (line 5) mixes unrelated repeating fields` | Fields in one group repeat on different branches; split the group |
| `Alias "street" is used by nodes ... and ...` | Two nodes share an alias; the last one is used, so use a dotted path |

## Where the compiled plan goes

During `index`, the builder compiles `<project folder>/pages/<graph slug>.md` for each model that has one, and writes the plan to `page-plans/<graphid>.json` in the output directory. The manifest lists it under `outputs.pagePlans` and marks the model with `pagePlan: true`; see [Build manifest](reference-manifest.md). The browser never parses Markdown or searches the graph.

A template error fails the build, and the message names each file and line (`pages/place.md:6: Unknown field ...`). Warnings are printed and the build continues. A hand-written `pages/<graph slug>.html` takes precedence: when both exist the `.md` is skipped and the build logs that. A site with no `pages/` folder writes no plans.

## How a page is rendered

`renderPlan(resource, plan)` from the templates package's `./runtime` export fills a compiled page with the values of one loaded resource and returns plain data: sections, groups, rows, fields and values. It builds no HTML. A value is `{text, kind, href?}`, where `kind` is `text`, `date`, `link` or `markdown`. The page components sanitise `markdown` values.

Only the fields the page names are read. The renderer does not walk the whole resource. For each repeating node it lists the entries once, in card order, then reads each field of that entry by its own path. The resource must already hold its tiles, as one from `graphManager.getResource` does.

Repeats and filters apply to each entry, not to the finished text:

| Setting | Result |
|---|---|
| `repeats: rows` | One row per entry of the repeating node. A field that a filter did not pick for that entry is empty in that row |
| `repeats: list` | One row; each field shows the values of its entries together |
| `repeats: first` | One row; each field shows its first entry only |
| `where <field> is <value>` | Keeps the entries whose sibling field shows that label |
| `else the first` | If no entry matched, uses the first entry |
| `the rest` | Uses the entries the field above it in the group did not use. With nothing above it, every entry but the first |
| `hide-empty` | Drops empty fields, then empty rows, then empty groups and sections |

`as link` on a resource reference gives `href` as `?slug=<slug>`, so the link works on the asset page.

## Errors

Each error names its line. The messages a writer will see:

| Message | Cause |
|---|---|
| `Missing required frontmatter key "model"` | No `model` in the frontmatter |
| `Unknown frontmatter key "colour"` | A key not in the table above |
| `Invalid view "private". Allowed: public, full` | A bad value for `view`, `repeats`, `hide-empty` or `icons` |
| `Unknown group attribute "size"` | An attribute other than `icon` or `repeats` |
| `Unknown qualifier "as colour"` | A qualifier outside the list, shown with the allowed forms |
| `"else the first" must come straight after a "where" qualifier` | `else the first` with no `where` before it |
| `Invalid field target "Name value"` | A target with a capital letter, a space or another character |
| `A field must sit under a ### group` | A field list outside a group |
| `A level 4 heading is not allowed` | A heading other than `##` or `###`; the message lists the allowed forms |
| `A nested list is not allowed` | A list inside a field list |
| `A code block is not allowed` | A code block, table or block quote |
