# @starches/contracts

The one package the builder and the frontend must agree on (contract C10). It holds types, JSON Schemas and validators only: no runtime dependencies and no behaviour beyond validation.

```sh
npm run build -w @starches/contracts
npm test -w @starches/contracts
```
