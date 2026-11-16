export { loadSpatial, createSpatial } from './search/spatial.js';
export type { Spatial, FeatureRecord, Bbox, SpatialRow, PointInfo } from './search/spatial.js';
export { createViewport, clipToPolygon } from './search/viewport.js';
export type { Viewport } from './search/viewport.js';
export { createPolygonFilter } from './search/polygon-filter.js';
export type { MapDrawService, SelectionPolygonService } from './features/draw.js';
export { runFeatures } from './features/feature.js';
export { createRegistry, mapRegistry } from './features/registry.js';
export type { Registry, ExtensionPoints } from './features/registry.js';
export type { MapFeature, MapFeatureContext, MapButton, MapLoadState } from './features/feature.js';
export { resolveMapConfig, substituteApiKeys, DEFAULT_FEATURES } from './config.js';
export type {
  MapConfig,
  BasemapConfig,
  BasemapDefinition,
  BasemapLoadResult,
  IBasemapLoader,
  OverlayConfig,
  OverlayDefinition,
  RasterBasemapConfig,
  ArcGISVectorBasemapConfig,
  MapLibreStyleBasemapConfig,
  VectorTileSupplementConfig,
  RasterOverlayConfig,
  GeoJSONExtrusionOverlayConfig,
} from './config.js';
export { getBasemapLoader, registerBasemapLoader, registerBuiltInBasemaps } from './basemaps/index.js';
export { arcgisTransformRequest } from './basemaps/arcgis-request.js';
export { loadOverlay, registerBuiltInOverlays } from './layers/overlays.js';
export { FlatbushManager } from './search/flatbush-manager.js';
export type { MapPageHost } from './element/map-controller.js';
export type { MapHost, Card } from './element/host.js';
export { defaultPopupFields } from './layers/popup.js';
export type { PopupFields } from './layers/popup.js';
