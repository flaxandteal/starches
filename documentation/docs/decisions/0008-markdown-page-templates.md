# 0008. Markdown page templates with alias-only fields

**Status:** Accepted, with a condition: test with a non-developer before committing (decision D9, contract C11)

## Context
Today's page templates are mostly Handlebars plumbing that nobody outside the dev team can maintain. An earlier plan proposed YAML, which was deferred.

## Decision
- Page templates are plain Markdown with a small set of fixed rules. Front matter sets the model and defaults, headings define sections, and fields are named by their node alias.
- The builder compiles the template to a page, expanding aliases into data paths and planning loops at build time.
- Unknown fields fail the build with a clear message.
- A hand-written HTML page, if present, wins (see 0007).

## Consequences
- Adding or reordering a field is an edit a non-developer can make.
- Render time must be the same or faster than today's templates, and this is benchmarked.
- If the non-developer test fails, this record is revisited.
