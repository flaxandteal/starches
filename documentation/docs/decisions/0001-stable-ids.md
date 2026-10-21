# 0001. Stable IDs, and the Pagefind hash as the search join

**Status:** Accepted (decisions D1, contract C1)

## Context
Records are joined across the text index, the spatial index and the map features by the Pagefind hash. That hash is a content hash, so it changes when a record changes or Pagefind is upgraded. The register bitmask depends on the order registers were first seen and caps at about 53 registers. Slugs get collision suffixes that depend on processing order. `resourceinstanceid` is stable.

## Decision
- Anything that persists or crosses a build uses `resourceinstanceid`: URLs, session storage, observations, overlays, relations and links.
- The slug stays as the readable URL and the asset filename. The manifest records the id-to-slug mapping.
- The Pagefind hash stays as the join for search and the map viewport filter, within one build only. A Pagefind result exposes only its hash until its fragment is fetched, and filtering by map area on IDs would mean fetching a fragment for every text result.
- Hashes are recorded against the manifest's build ID and are never stored in anything that outlives the build.
- The spatial id list carries the hash, the ID and the register index.
- The register bitmask is replaced by a register table in the manifest, sorted by register slug. The bitmask is kept only if it is measurably faster.
- A record with no `resourceinstanceid` fails the build unless explicitly opted out.

## Consequences
- Search, then detail, then back works across a rebuild, because only IDs are stored.
- Any code that stores a hash in a URL or in session storage is a bug.
- A small number of existing records lack an ID and will need fixing at source.

## Exception (2026-10-21)
- Prev/next navigation stores the ordered Pagefind hashes of a search, with the manifest's `buildId`, in session storage. That way the asset page fetches only its two neighbours, and needs no ID index (`ids.json`).
- The asset page ignores the stored list when the `buildId` differs, so a hash is never used outside its build.
- If this causes problems, revisit. The fallback is storing `{id, slug}` pairs from `data()`, capped. See NEXT-CHANGES.md, "Direction: retire `ids.json`".
