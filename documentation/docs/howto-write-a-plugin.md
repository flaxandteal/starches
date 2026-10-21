# Write a plugin

A {{ product }} plugin adds a feature to a page without changing the core: a basemap type, an overlay type, a map control. It is an object with a `setup` function, passed to `use`. Inside `setup` it registers what it adds on an extension point.

## The shape of a plugin

```ts
import type { SitePlugin } from '@starches/contracts/runtime';

export const myPlugin: SitePlugin = {
  name: 'my-plugin',
  version: '1.0.0',
  requires: { contracts: '1' },
  configSchema: {},
  setup(core) {
    // register extensions here
  },
};
```

`requires.contracts` is the major version of the contracts the plugin was written for. If it differs from the page's, `use` reports an `error` event and does not call `setup`.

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

export const arcgisPlugin: SitePlugin = {
  name: 'arcgis',
  version: '1.0.0',
  requires: { contracts: '1' },
  configSchema: {},
  setup(core) {
    core.extend('basemap-loader', arcgisLoader);
  },
};
```

A basemap whose `type` is `arcgis-vector` in the site config now loads through this plugin.

## Add an overlay type

The `overlay-type` point takes `{ type, load(map, overlay) }`. An overlay whose type has no handler loads as a raster layer, so only register a type that needs something different.

## Register the plugin

Call `use` on the site instance before the map loads:

```ts
getSiteInstance().use(myPlugin);
```

Using the same plugin twice (two page bundles can both import it) is safe: a second `use` with the same name and version does nothing. A different version under the same name is reported as an `error` event. A `setup` that throws is reported the same way, and the page carries on.

A plugin reads its own settings from `config.plugins[name]`. The page does not validate them.
