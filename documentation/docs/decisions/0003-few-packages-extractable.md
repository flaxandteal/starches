# 0003. Few packages, a workspace monorepo, kept extractable

**Status:** Accepted (decision D3, contracts C10 and C14)

## Context
The pieces need to be versioned so repos stop having to be released together, but many tiny packages add overhead.

## Decision
- One repo with npm workspaces. A separate package exists only for something optional or heavy.
- Core is headless, and its providers are subpath exports (Pagefind, spatial, Alizarin) rather than separate packages.
- Separate packages: contracts, the optional relations package, the optional sync package, tokens and themes, components, the builder, and one package per plugin.
- Each package is self-contained: its own `package.json`, config, tests and README. Packages depend on each other only by package name and version.
- A verify check rejects cross-package relative imports, so any package can later be split out with `git subtree split`, keeping its history.
- Repos then need to move together only on a contracts major version.

## Consequences
- Fewer things to release and keep in step.
- Extraction stays cheap, but only while the boundary check keeps passing.
