# 0011. Isolation on the next line with /v3

**Status:** Accepted (contract C14)

## Context
Live sites build from tags on the main branch, through the Hugo module and an npm git tag. A stray merge, tag or deploy from the rebuild could reach production.

## Decision
- The rebuild lives in the same repo on a long-lived `next` branch, and nothing merges into the main branch until a deliberate cut-over.
- The Go module path on `next` ends in `/v3`, so an existing import can never resolve to `next` code.
- `next` only gets `v3.0.0-next.N` tags, and CI rejects any other tag. Repos imported into it are fetched without tags.
- npm packages publish under a new scope with the `next` dist-tag, so names never collide with live ones.
- The deploy workflows are removed on `next` and replaced by CI with no deploy step.
- Live fixes land on the main branch first and are cherry-picked forward, never the other way.
- Site repos are not changed. Testing uses a local copy pointed at `next`.

## Consequences
- Live sites are unaffected until each one is migrated.
- Fixes must be forward-ported by hand.
