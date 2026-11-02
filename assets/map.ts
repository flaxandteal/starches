import { mapRegistry } from '@starches/map';
import { drawFeature } from '@starches/map/draw.js';
import { registerArcgisBasemaps } from '@starches/map/basemaps/arcgis.js';
// A named import: package.json `sideEffects` does not list the glue, so a bundler applying it drops a bare import.
import { instance } from './map-glue';

// The Hugo map page's entry; the page bundles load the glue and these add-ons separately.
registerArcgisBasemaps(instance);
mapRegistry(instance).extend('map-feature', drawFeature);
