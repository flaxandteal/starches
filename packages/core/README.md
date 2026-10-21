# core

Headless core: no DOM, no rendering engines. It runs in Node and
in the browser bundle.

It imports only the contracts package's runtime subpath (never its barrel).
Subpath exports are added by the providers that need them.

```sh
npm run build -w packages/core
npm test -w packages/core
```
