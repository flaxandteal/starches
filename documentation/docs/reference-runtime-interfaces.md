# Runtime interfaces

The types core, providers, components and plugins code against. They live in the `./runtime` subpath of the contracts package, which loads nothing generated.

## Providers

| Interface | Methods |
|---|---|
| `Relations` | `related(id)`, `query(ir)` |
| `Sync` | `pull()`, `push(ops)`, `observations(id)` |

A `PagefindHash` is only valid within one build. Anything stored is a `ResourceId` (the `resourceinstanceid`).

## Events

Event names are prefixed with `{{ event_prefix }}`.

| Event | Detail |
|---|---|
| `{{ event_prefix }}results` | `AssetRef[]` |
| `{{ event_prefix }}select` | `ResourceId \| null` |
| `{{ event_prefix }}bounds` | `Bbox` |
| `{{ event_prefix }}context` | `SearchContext` |
| `{{ event_prefix }}error` | `Error` |

`eventName('results')` builds the prefixed name.

## Instance

The site instance (`CoreApi`) has `provide`, `get`, `on` and `emit`. Config is reached with `get('config')`; the instance has no synchronous config field.

## Extension points

The map add-on owns these. `mapRegistry(instance)` from `@<scope>/map` returns the lists, shared through the site instance, with `extend(point, value)` and `extensions(point)`.

| Point | Value |
|---|---|
| `basemap-loader` | `canLoad(config)`, `load(map, basemapId, config, insertBefore?)` |
| `overlay-type` | `type`, `load(map, overlay)` |
| `map-feature` | `name`, `setup(ctx)`; the interface is in `packages/map/src/features/feature.ts` |
