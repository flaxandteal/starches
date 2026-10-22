# Add a basemap or overlay type

A {{ product }} site can add a basemap type or an overlay type without changing the core. A site script registers a handler on the map add-on's registry, from `@<scope>/map`, before or after the map loads.

```ts
import { mapRegistry } from '@<scope>/map';

mapRegistry(getSiteInstance()).extend('basemap-loader', arcgisLoader);
```

The registry is shared through the site instance, so the site script and the map bundle see the same lists whichever runs first.

## Add a basemap type

The `basemap-loader` point takes an object with two methods. `canLoad(config)` says whether the loader handles a basemap config, usually by its `type`. `load(map, basemapId, config, insertBefore)` adds the sources and layers and returns their ids. The first registered loader whose `canLoad` is true wins.

The ArcGIS vector loader is a good model. This sketch shows its shape:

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
