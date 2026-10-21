# Relations provider (ros-madair)

Optional relations provider: finds the resources linked to and from a resource, and lists a model's resources page by page, using the Ros Madair index. It runs on the v1 engine (`SparqlStore`); the engine is loaded with `import()` on first use and nothing in core imports this package.

```ts
import { createRelations } from '@starches/ros-madair';

const relations = createRelations({ wasmModule, indexBaseUrl, rdfBaseUri });
const links = await relations.related(resourceId);
const search = await relations.modelResources(graphId);
const firstPage = await search.loadNext();
```

`wasmModule`, `indexBaseUrl` and `rdfBaseUri` are the `relations` config keys. `onMetaDiscovered` is called with the names and slugs found while resolving links. `query` is not supported by the v1 engine and rejects.

`related` returns full `Relation` records, not the bare ids of the `Relations` contract, until the contract is widened.

The `window.sparqlStore` debug global that the page code set is deliberately removed: this package has no DOM.

```sh
npm run build -w packages/ros-madair
npm test -w packages/ros-madair
```
