# Add a basemap or overlay type

A {{ product }} site can add a basemap type or an overlay type without changing the core. A site script registers a handler on the map add-on's registry, from `@<scope>/map`, before or after the map loads.

```ts
import { siteInstance } from '@<scope>/core';
import { mapRegistry } from '@<scope>/map';

mapRegistry(siteInstance()).extend('basemap-loader', arcgisLoader);
```

The registry is shared through the site instance, so the site script and the map bundle see the same lists whichever runs first.

## Add a basemap type

The `basemap-loader` point takes an object with two methods. `canLoad(config)` says whether the loader handles a basemap config, usually by its `type`. `load(map, basemapId, config, insertBefore)` adds the sources and layers and returns their ids. The first registered loader whose `canLoad` is true wins.

The ArcGIS vector loader (`packages/map/src/basemaps/arcgis.ts`) is a good model. The built-in raster and style loaders and the overlay types live in `packages/map/src/basemaps/` and `layers/overlays.ts`, and the map bundle registers them through `registerBuiltInBasemaps`, `registerArcgisBasemaps` and `registerBuiltInOverlays`. This sketch shows its shape:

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

A map feature (drawing is the first) is switched on by config and implements `MapFeature` from `packages/map/src/features/feature.ts`: a `name` and a `setup(ctx)` that receives the map, the spatial index, the site instance, the feature's options and `addButton`. `setup` may return a function that removes the feature. Register it on the `map-feature` point.

Drawing is the worked example. `packages/map/src/features/draw.ts` exports `drawFeature`, and the map page bundle registers it with `mapRegistry(siteInstance()).extend('map-feature', drawFeature)` (the draw add-on in `packages/ui-build/src/pages.ts`, on unless `map.features` leaves `draw` out). Its `setup` adds the draw control and two buttons through `addButton`, keeps the page's polygon in step through the `selectionPolygon` service, and returns a function that removes the control. The map then calls `runFeatures` with the names listed in `map.features`, which defaults to `{ "draw": {} }`; a feature that is registered but not listed is not set up. A name that is listed but not registered logs a warning.

## Add a MapLibre plugin to your site

A site adds its own map feature from config, with no change to {{ product }}'s files. Write the feature as a module in the site's project folder (`{{ product_slug }}/`), list it under `map.plugins`, and switch it on under `map.features`, as with the built-in features.

This plugin, `{{ product_slug }}/map/centre-marker.ts`, draws a circle where the map started and adds a toolbar button that shows and hides it:

```ts
import { siteInstance } from '@<scope>/core';
import { mapRegistry } from '@<scope>/map';

mapRegistry(siteInstance()).extend('map-feature', {
  name: 'centreMarker',
  setup({ map, options, addButton }) {
    const id = 'centre-marker';
    const color = typeof options.color === 'string' ? options.color : '#d4351c';
    map.addSource(id, { type: 'geojson', data: { type: 'Point', coordinates: map.getCenter().toArray() } });
    map.addLayer({ id, type: 'circle', source: id, paint: { 'circle-radius': 8, 'circle-color': color } });
    let shown = true;
    const button = addButton({
      label: 'Show start point',
      icon: 'fa fa-crosshairs',
      pressed: true,
      onClick() {
        shown = !shown;
        map.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none');
        button.setPressed(shown);
      },
    });
    return () => {
      map.removeLayer(id);
      map.removeSource(id);
    };
  },
});
```

Then in the site config:

```yaml
params:
  {{ product_slug }}:
    map:
      plugins: [map/centre-marker.ts]
      features: { draw: {}, basemapSwitcher: {}, overlayToggles: {}, centreMarker: { color: '#0b0c0c' } }
```

A site built with the CLI and no Hugo puts the same `map` block in `{{ product_slug }}/site.json`.

- Each plugin is bundled into the map page after the map element and registers before the map loads, so `setup` runs once the map and its features are ready. Leave a plugin out of `map.features` and it adds nothing.
- A plugin may import `maplibre-gl`, `@<scope>/map`, `@<scope>/core` and any npm package the site has installed. Its `maplibre-gl` is the copy the map uses, never a second one, so MapLibre's own controls and community plugins work on the map as they are.
- A path in `map.plugins` that is not in the project folder fails the build and names it. A plugin that throws as it loads, or in `setup`, logs a warning and the map carries on without it.
- The `map.features` options reach `setup` as `options`, unchecked: a plugin checks its own.
