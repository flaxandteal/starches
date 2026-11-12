# 0003. Few packages, a workspace monorepo, kept extractable

**Status:** Accepted (decision D3, contracts C10 and C14), amended 2026-10-21 and 2026-11-12

## Context
The pieces need to be versioned so repos stop having to be released together, but many tiny packages add overhead.

## Decision
- One repo with npm workspaces. A separate package exists only for something optional or heavy.
- Core is headless, and its providers are subpath exports (Pagefind, spatial, Alizarin) rather than separate packages.
- Separate packages: contracts, the optional relations package, the optional sync package, tokens and themes, components, the builder, and one package per plugin.
- Every folder under `packages/` is a real workspace package, `@<scope>/<folder>`, with its own `package.json`, `exports` and dependencies. Other code reaches it only through the doors its `exports` lists, and a site installs only the packages it uses. The packages are set up to publish but not yet published (2026-11-12, superseding the plain folders of 2026-10-21). See [packages](../reference-packages.md).
- A verify check rejects cross-package relative imports, so any package can later be split out with `git subtree split`, keeping its history.
- Repos then need to move together only on a contracts major version.

## Consequences
- Fewer things to release and keep in step.
- Extraction stays cheap, but only while the boundary check keeps passing.
