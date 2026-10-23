# Add a basemap or overlay type

A {{ product }} site can add a basemap type or an overlay type without changing the core. A site script registers a handler on the map add-on's registry, from `@<scope>/map`, before or after the map loads.

```ts
import { mapRegistry } from '@<scope>/map';

mapRegistry(getSiteInstance()).extend('basemap-loader', arcgisLoader);
```

The registry is shared through the site instance, so the site script and the map bundle see the same lists whichever runs first.

## Add a basemap type

The `basemap-loader` point takes an object with two methods. `canLoad(config)` says whether the loader handles a basemap config, usually by its `type`. `load(map, basemapId, config, insertBefore)` adds the sources and layers and returns their ids. The first registered loader whose `canLoad` is true wins.

The ArcGIS vector loader (`packages/map/src/basemaps/arcgis.ts`) is a good model. The built-in raster and style loaders and the overlay types live beside it in `packages/map/src/`, and the map bundle registers them through `registerBuiltInBasemaps`, `registerArcgisBasemaps` and `registerBuiltInOverlays`. This sketch shows its shape:

```ts
const arcgisLoader = {
  canLoad: (config) => config.type === 'arcgis-vector',
  async load(map, basemapId, config, insertBefore) {
    // add sources and layers to the map for config.url
    return { basemapId, layerIds: [...], sourceIds: [...] };
  },
};
```

A basemap whose `type` is `arcgis-vector` in the site config now loads through this loader.

## Add an overlay type

The `overlay-type` point takes `{ type, load(map, overlay) }`. An overlay whose type has no handler loads as a raster layer, so only register a type that needs something different.

## Add a map feature

A map feature (drawing is the first) is switched on by config and implements `MapFeature` from `packages/map/src/feature.ts`: a `name` and a `setup(ctx)` that receives the map, the spatial index, the site instance, the feature's options and `addButton`. `setup` may return a function that removes the feature. Register it on the `map-feature` point.

Drawing is the worked example. `packages/map/src/draw.ts` exports `drawFeature`, and `assets/map.ts` registers it with `mapRegistry(instance).extend('map-feature', drawFeature)`. Its `setup` adds the draw control and two buttons through `addButton`, keeps the page's polygon in step through the `selectionPolygon` service, and returns a function that removes the control. The map then calls `runFeatures` with the names listed in `map.features`, which defaults to `{ "draw": {} }`; a feature that is registered but not listed is not set up. A name that is listed but not registered logs a warning.
