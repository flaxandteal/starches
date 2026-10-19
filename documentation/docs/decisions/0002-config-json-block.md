# 0002. Config as one JSON block

**Status:** Accepted (decision D2, contract C4)

## Context
Config reaches the page by four routes today, and they have drifted: some keys never arrive, some have mismatched names, and some are dead.

## Decision
- One JSON document, described by a JSON Schema, with TypeScript types generated from it.
- It is delivered in a `<script type="application/json">` block whose id comes from the brand file. Data blocks are not executed, so this is safe under a strict content security policy, and any static site generator or hand-written page can emit one.
- Chosen over a data attribute because the script block copes better with large configs and escaping.
- Merge order is defaults, then site, then page.
- It is validated at start-up, with errors that name the bad key.
- Sections cover paths, search, map, asset, relations, i18n, theme and one entry per plugin, where each plugin brings its own schema fragment.
- A `configVersion` field gives a migration path.

## Consequences
- The Hugo side shrinks to merging site and page params and emitting JSON.
- TypeScript no longer reads template params or window globals.
- Plugins can extend config without touching the core schema.
