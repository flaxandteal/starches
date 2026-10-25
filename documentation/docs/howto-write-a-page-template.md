# Write a page template

A {{ product }} page template is a short Markdown file that lists the fields to show for one Arches model. You can start from a scaffold of the model, or convert a Handlebars template you already have. The templates package does both. The `template init` and `template convert` commands of `{{ cli }}` wrap the two functions described here. The format itself is in [Page templates](reference-page-templates.md).

## Start from a scaffold

`scaffold(graph)` takes a model's graph JSON (the bare graph, or the file's `{graph: [g]}` wrapper) and returns a starter template as a string:

```
---
model: Place
---

## Overview

### Names
- Name: name_value
- Name Use Type: name_use_type

### Addresses
- Street: street
...
```

- Every nodegroup becomes a `###` group, titled with its card name. Groups follow the cards' `sortorder`. When two cards tie, the nodegroup whose top node comes first in the graph goes first. A child nodegroup follows its parent.
- Every data node becomes a `- Label: alias` line. Semantic nodes and nodes without an alias are skipped.
- Everything sits under one `## Overview`.

The result parses and plans against its own graph with no errors, so it is a safe place to start editing.

## Edit it

1. Delete the groups and fields you do not want to show. A field you leave out is simply not shown.
2. Reorder groups and fields. The page shows them in file order.
3. Rename labels and group titles. Only the alias after the colon has to match the graph.
4. Add [qualifiers](reference-page-templates.md) after the alias, for example `name_value, where name_use_type is Primary, else the first`, then `name_value, the rest` on the next line.
5. Split `## Overview` into the sections your page needs.
6. Join fields of one tile into one value with a quoted string, label values from another field, or format them:

    ```markdown
    - Lot on Plan: "{lot}/{plan}"
    - Period: "{construction_phase_start_date} - {construction_phase_end_date}"
    - Coordinates: geospatial_coordinates, as coordinates
    - Related Person: actor, label from role_type
    - Status: heritage_status, as status_badge
    ```

    `as status_badge` is not built in, so your site provides it in `site.ts`: see [Customise from your site](howto-customise-from-your-site.md#format-a-value-with-your-own-handler).

## Convert an existing Handlebars template

`convertHb(source, {model})` takes the text of a `*-hb.md` template and returns `{markdown, report}`. Pass the Arches model name as `model`. If you leave it out, the file starts with `model: CHANGE-ME`, which you must replace.

What it converts:

| Handlebars | New format |
|---|---|
| `<!--section:asset-overview-->` | `## Asset Overview` |
| `::Title:: ... ::end::` | `### Title` |
| `[Label] {% raw %}{{{ a.b.alias }}}{% endraw %}` | `- Label: alias` |
| `{% raw %}{{#each}}{% endraw %}` and `{% raw %}{{#if field}}{% endraw %}` around value lines | dropped, because the page repeats rows and hides empty fields itself |
| `{% raw %}{{#if (equal f "V")}}{% endraw %}` around a value line | `, where f is V` |
| the Names idiom (`includes ... "Primary"`) | a `where ... else the first` line and a `the rest` line |
| `[Label] {% raw %}{{{ . }}}{% endraw %}` inside `{% raw %}{{#each a.b.c}}{% endraw %}` | `- Label: c` |
| HTML with no Handlebars | unchanged |

Anything else, such as the helpers `clean`, `or`, `any` and `pointToCoords`, or a value built from several expressions, becomes a comment in the output:

```
<!-- TODO: convert by hand (value is not a single alias)
[Lot] {% raw %}{{ lot }}/{{ plan }}{% endraw %}
-->
```

Each comment has a matching entry in `report.todo`, with the source line number, the reason and the original text. `report.converted` counts the field lines written.

The converter's bar is "converts, with a report". It does not promise that the new template renders the same as the old one. Read the report, then work through the TODO comments one at a time: write the field line by hand, or delete the comment if you no longer want the field. A converted template always parses, so you can check it as you go.

## Commands

- `{{ cli }} template init <model>` writes a starter template for a model into `<projectFolder>/pages/`, unless one is there.
- `{{ cli }} template convert <file> --model <model>` converts a Handlebars template and prints the report.

See [Command line](reference-cli.md) for the rest.
