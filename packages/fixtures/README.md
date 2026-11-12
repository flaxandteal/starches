# Fixtures

A small synthetic Arches dataset for tests and benchmarks: 40 Place and 11 Person resources, two models and two concept collections, all invented. It covers the awkward cases a builder or template has to survive (multiple names with and without a Primary, nested cardinality-n tiles, several geometries, no geometry, a resource with no `resourceinstanceid`, a private source, a very long description, related resources, a public record linking to a private one, two registers). `data/README.md` maps each case to its resource IDs.

`data/` is committed, so consumers read it directly and never run the generator. `data/prebuild/` has the layout the builder expects in its working directory, and the builder runs over it as shipped, with no patching: `graphs.json` names have no `.json`, a minimal `Registry` model exists, and resources of public sources carry `__scopes: ["public"]`. The resource without a `resourceinstanceid` is alone in `business_data/place-missing-id.json`, which is not a source, so it cannot break the others.

## Regenerate

The models and resources are described in `model/`. After changing them:

```sh
npm run generate -w packages/fixtures
```

`npm run build -w packages/fixtures` regenerates into a temp directory and fails if the result differs from the committed `data/`. The generator is deterministic (fixed UUIDs, no dates or randomness).
