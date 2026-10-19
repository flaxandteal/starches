# 0004. URL parameters are public

**Status:** Accepted (decision D5)

## Context
People bookmark and share links to searches and maps, so the URL parameters are used outside our control.

## Decision
Existing URL parameters stay backward compatible indefinitely. They are treated as a public interface. Anything new is additive.

## Consequences
- A parameter cannot be renamed or removed without keeping the old form working.
- Persistent identity in URLs uses `resourceinstanceid` (see 0001).
- Tests should cover the existing parameters so a regression is caught.
