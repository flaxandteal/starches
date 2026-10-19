# 0006. Pagefind 1.5, wrapped in our components

**Status:** Accepted (decision D7, contract C8)

## Context
We run a fork of Pagefind 1.3.0. Upstream is at 1.5. The fork adds an index catalogue call that the builder needs, plus UI tweaks that the new component UI makes unnecessary.

## Decision
- Move to Pagefind 1.5, and shrink the fork to the one catalogue commit, offering it upstream so the fork can go away.
- Pagefind's components are an internal part of our search element, and a site never sees them unless it opts in. Our results and card elements register with the Pagefind instance, and we add map filtering, the selection polygon, search context and the card schema around it.
- A site can opt in to raw Pagefind through a slot, an exposed instance, or a config switch.
- Metadata search weights are set explicitly: card fields that should not affect ranking get weight 0, and the title is boosted.
- Before committing, a spike confirms Pagefind components work inside our shadow root, including keyboard and ARIA links.

## Consequences
- Better accessibility and keyboard support, and smaller indexes.
- On upgrade we must re-check the fragment format, that hashes still match the catalogue, and the base64 fallback.
- The index format changes, so indexes must be rebuilt.
