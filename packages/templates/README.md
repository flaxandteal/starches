# templates

Parses the Markdown page format into a typed, JSON-plain AST.

```sh
npm run build -w packages/templates
npm test -w packages/templates
```

- `parse(source)` returns `{page, errors}` and never throws. Every problem is an entry in `errors`, with the line it is on and the allowed forms.
- `parseFieldRule(text, line)` parses one field rule (`name_value, where use_type is Primary, else the first`). It is exported because search definitions use the same rules.
- `plan(page, graph)` takes a parsed page and a graph's JSON (the bare graph or the file's `{graph: [g]}` wrapper) and returns `{plan, errors, warnings}`. It expands each alias to its node chain, marks the cardinality-n loop steps and the list leaves that flatten, sets `repeatsOn` for groups, and checks `where` fields. The plan is plain JSON. It does not import Alizarin: empty aliases are skipped and the last of two nodes sharing an alias wins, with a warning, as in Alizarin.
- `indexGraph(graph)` and `closest(name, candidates)` are the alias index and the did-you-mean helper the planner uses.
- `parse` checks only the shape of a field target (an alias or a dotted path). Checking it against a graph is the planner's job.
- `scaffold(graph)` returns a starter template for a graph: one `###` group per nodegroup in card `sortorder`, one field line per data node. Its output parses and plans against the same graph with no errors.
- `convertHb(source, {model})` converts a Handlebars `*-hb.md` template and returns `{markdown, report}`. What it cannot convert becomes a `<!-- TODO -->` comment in the markdown and an entry in `report.todo`. The result parses with no errors but is not promised to render the same as the original.
- `renderPlan(resource, plan)` from this package's `./runtime` export resolves only the fields a plan names on a loaded Alizarin resource and returns sections, groups, rows, fields and values as plain data. `renderSection` renders one section, and `resolveField(resource, rule, tileId?)` resolves one field (the builder reuses it). The runtime imports nothing from Alizarin: it calls methods on the resource it is given, so `alizarin` is a peer dependency of any version.

The format is described in `documentation/docs/reference-page-templates.md`.
