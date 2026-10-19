# 0007. One override folder and plain-HTML binding

**Status:** Accepted (decision D8, contract C9)

## Context
Customising a site today means writing Handlebars and slot markup, which only developers can do, and unescaped output has caused injection risk and content security problems.

## Decision
- A site drops plain files into one folder, with `pages` and `components` inside. The site file always wins over the shipped default.
- Overrides bind data with plain HTML attributes: fill text, set an attribute, repeat per item, and show or hide when empty. Text is set through `textContent`, so it is escaped by default. Rich text goes through one sanitised path.
- Overrides are bundled at build time as templates and cloned by the component on connect. No template engine runs in the browser.
- Each component has a structure stylesheet that is never overridden (focus, screen-reader text, reduced motion) and a design stylesheet that can be replaced.
- A hand-written HTML page takes precedence over a Markdown page template.
- The build validates overrides against the card schema and known components, and accessibility tests run on each site's built output.

## Consequences
- Non-developers can restyle and re-lay-out components.
- Handlebars and inline handlers go away.
- Sites with no build step can list override files in config, which is slower but still safe.
