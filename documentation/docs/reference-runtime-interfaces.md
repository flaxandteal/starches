# Runtime interfaces

The types core, providers, components and plugins code against. They live in the `./runtime` subpath of the contracts package, which loads nothing generated.

## Providers

| Interface | Methods |
|---|---|
| `TextSearch` | `search(q, filters)`, `getById(id)` |
| `SpatialIndex` | `idsInBounds(bbox)`, `nearest(pt)`, `pointOf(hash)` |
| `Features` | `inBounds(bbox)`, `forIds(ids)` |
| `Records` | `load(slugOrId)` |
| `Relations` | `related(id)`, `query(ir)` |
| `Sync` | `pull()`, `push(ops)`, `observations(id)` |

`SpatialIndex` works in `PagefindHash` values, which are only valid within one build. Anything stored is a `ResourceId` (the `resourceinstanceid`).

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

`CoreApi` has `provide`, `get`, `on` and `emit`. `SiteInstance` adds `use`, `extend` and `extensions`. Config is reached with `get('config')`; the instance has no synchronous config field.

## Plugins

A plugin is `{ name, version, requires, configSchema, setup(core) }`. `setup` receives the `SiteInstance`.

## Extension points

| Point | Value |
|---|---|
| `basemap-loader` | `canLoad(config)`, `load(map, basemapId, config, insertBefore?)` |
| `overlay-type` | `type`, `load(map, overlay)` |
| `map-options` | function from options to options |
| `detail-action` | `id`, `run(ctx)` |
| `map-control` | `id`, `buttons(container)`, `attach(map, hooks)`, `clear(skipCallback?)` |
| `image-gallery` | `show(container, images)` |
| `page-type` | `model`, `element` |
