# core

Headless core: no DOM, no rendering engines. It runs in Node and
in the browser bundle.

It imports only the contracts package's runtime subpath (never its barrel).
Exports: `CORE_CONTRACTS_VERSION`, `slugify`.
`createSiteInstance({ target })` returns the instance: `provide`/`get` for providers (first `provide` per name wins) and `on`/`emit` for typed events on `target`.
Subpath exports are added by the providers that need them.

```sh
npm run build -w packages/core
npm test -w packages/core
```
