# templates

Parses the Markdown page format into a typed, JSON-plain AST.

```sh
npm run build -w packages/templates
npm test -w packages/templates
```

- `parse(source)` returns `{page, errors}` and never throws. Every problem is an entry in `errors`, with the line it is on and the allowed forms.
- `parseFieldRule(text, line)` parses one field rule (`name_value, where use_type is Primary, else the first`). It is exported because search definitions use the same rules.
- `parse` checks only the shape of a field target (an alias or a dotted path). Checking it against a graph is the planner's job.

The format is described in `documentation/docs/reference-page-templates.md`.
