import { Map as MLMap, GeolocateControl, StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { makeSearchQuery, getGeoBounds, updateSearchParams, getSearchParams, getSelectionPolygon } from './searchContext';
import {
  FlatbushManager,
  arcgisTransformRequest,
  clipToPolygon,
  filterByPolygon,
  getBasemapLoader,
  loadOverlay,
  mapRegistry,
  registerBuiltInBasemaps,
  registerBuiltInOverlays,
  resolveMapConfig as resolveConfig,
  runFeatures,
} from '@starches/map';
import type { MapConfig, BasemapLoadResult, MapHost } from '@starches/map';
import { BasemapSwitchControl, OverlayToggleControl, basemapOptionsFromConfig } from '@starches/map/controls.js';
import type { OverlayControlOption } from '@starches/map/controls.js';
import { cssNum, cssVar } from '@starches/map/css-vars.js';
import { buildIconConfig, preloadCategoryIcons, preloadSelectedCategoryIcons, buildCategoryIconExpression, buildSelectedCategoryIconExpression } from '@starches/map/icons.js';
import { LayerManager } from '@starches/map/layer-manager.js';
import { addMarkerImage } from '@starches/map/marker-image.js';
import { SELECTED_LAYER, SELECTED_SOURCE, resultFunction, selectFeatureAtCoordinates, showFeaturePopup } from '@starches/map/popup.js';
import { ResetViewControl } from '@starches/map/reset-control.js';
import type { TargetingMap } from '@starches/map/reset-control.js';
import { isTouch } from '@starches/map/touch.js';
import { drawFeature } from '@starches/map/draw.js';
import { registerArcgisBasemaps } from '@starches/map/basemaps/arcgis.js';
import { getConfig } from './managers';
import { getSiteInstance, getFlatbushManager, getMap, getSearchManager, resolvePrimaryMapWith, resolveFlatbushManagerWith, resolveMapManagerWith, IMapManager } from './managers';
import { loadTemplate } from './handlebar-utils';
import { debugWarn, debugError } from './debug';
import { loadManifest, outputUrl } from './manifest';
import { loadFragment } from './pagefind-fragment';

// Search reads this when it runs, so a page without the map bundle never loads the polygon filter.
getSiteInstance().provide('polygonFilter', filterByPolygon);
registerBuiltInBasemaps(getSiteInstance());
registerArcgisBasemaps(getSiteInstance());
registerBuiltInOverlays(getSiteInstance());
mapRegistry(getSiteInstance()).extend('map-feature', drawFeature);

const resolveMapConfig = (raw: any) => resolveConfig(raw, debugWarn);

const host: MapHost = {
  searchQuery: makeSearchQuery,
  loadFragment,
  outputUrl: async (key, fallback, values) => outputUrl(await loadManifest(), key, fallback, values),
  popupTemplate: loadTemplate('/templates/map-dialog-template.html'),
  debugWarn,
  debugError,
};

/**
 * Load all basemaps from config and return load results
 */
async function loadBasemapsFromConfig(
  map: MLMap,
  config: MapConfig,
  insertBefore?: string
): Promise<BasemapLoadResult[]> {
  const results: BasemapLoadResult[] = [];
  const defaultBasemap = config.defaultBasemap ?? config.basemaps[0]?.id;

  for (const basemap of config.basemaps) {
    const loader = getBasemapLoader(getSiteInstance(), basemap.config);
    if (!loader) {
      console.warn(`No loader found for basemap type: ${basemap.config.type}`);
      continue;
    }

    try {
      const result = await loader.load(map, basemap.id, basemap.config, insertBefore);
      results.push(result);

      // Show default basemap, hide others
      const visibility = basemap.id === defaultBasemap ? 'visible' : 'none';
      for (const layerId of result.layerIds) {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, 'visibility', visibility);
        }
      }
    } catch (e) {
      console.warn(`Failed to load basemap ${basemap.id}:`, e);
    }
  }

  return results;
}

async function updateBounds(map: TargetingMap) {
  const mapBounds = map.getBounds();
  const fb = await getFlatbushManager();

  if (fb && (await fb.getFiltered()) === false) {
    fb.setFiltered(null);
  } else if (fb) {
    const sw = mapBounds.getSouthWest();
    const ne = mapBounds.getNorthEast();
    const clipped = clipToPolygon([sw.lng, sw.lat, ne.lng, ne.lat], await getSelectionPolygon());
    if (clipped === 'empty') {
      fb.setFiltered(new Set());
    } else {
      fb.filter(clipped);
    }
  }

  const sm = await getSearchManager();
  const instance = await sm.getPagefindInstance();
  instance.retriggerSearch();
};

/**
 * Load all overlays from config and return layer ID mapping
 */
async function loadOverlaysFromConfig(
  map: MLMap,
  config: MapConfig
): Promise<Map<string, string>> {
  const layerIdMap = new Map<string, string>();

  if (!config.overlays) return layerIdMap;

  for (const overlay of config.overlays) {
    try {
      const { layerId } = await loadOverlay(getSiteInstance(), map, overlay);
      layerIdMap.set(overlay.id, layerId);
    } catch (e) {
      console.warn(`Failed to load overlay ${overlay.id}:`, e);
    }
  }

  return layerIdMap;
}

class MapManager implements IMapManager {
  fb!: Promise<FlatbushManager | undefined>;
  lm!: Promise<LayerManager | undefined>;
  layerManager?: Promise<LayerManager | undefined>;

  async getLayerManager() {
    if (this.layerManager) {
      return this.layerManager;
    }

    this.layerManager = new Promise<LayerManager | undefined>(async (resolve) => {
      const lm = new LayerManager(getSiteInstance(), host);
      const map = await getMap(); // We only build the layer manager for the "primary" map
      const fb = await getFlatbushManager();
      const sm = await getSearchManager();
      if (sm) {
        lm.initialize(map, fb);
        resolve(lm);
      } else {
        resolve(undefined);
      }
    });
    return this.layerManager;
  }

  async addMap(container: HTMLElement, center: [number, number], zoom: number, geoBounds: [number, number, number, number] | undefined, touch: boolean) {
    const fallbackStyle: StyleSpecification = {
      version: 8,
      sources: {},
      layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f0f0f0' } }]
    };

    const pitch = resolveMapConfig((await getConfig()).map).pitch || 0;
    const map: TargetingMap = new MLMap({
      style: fallbackStyle,
      pitch,
      bearing: 0,
      container: container,
      center: center,
      zoom: zoom,
      cooperativeGestures: touch,
      transformRequest: arcgisTransformRequest,
    } as any);

    if (!pitch) {
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
    }
    map.targeting = false;

    return new Promise<TargetingMap>((resolve) => {
      map.on('load', () => this.onMapLoad(map, resolve, center, zoom, geoBounds));
      const moveEnd = async function() {
        const map = await getMap();
        await updateBounds(map);
        map.targeting = false;
      };
      map.on('dragend', moveEnd);
      map.on('zoomend', moveEnd);
    });
  }

  async onMapLoad(map: TargetingMap, resolve: (map: TargetingMap) => void, defaultCenter: [number, number], defaultZoom: number, bounds?: [number, number, number, number]) {
    const config = await getConfig();
    const mapConfig = resolveMapConfig(config.map);
    const iconConfig = buildIconConfig(config.map?.icons);
    // Load basemaps and overlays from config
    let basemapResults: BasemapLoadResult[] = [];
    let overlayLayerMap = new Map<string, string>();

    // Load basemaps - don't pass insertBefore so they go on top of the background layer
    // (passing 'background' as insertBefore would put raster basemaps BELOW the background)
    basemapResults = await loadBasemapsFromConfig(map, mapConfig);

    // Load overlays
    overlayLayerMap = await loadOverlaysFromConfig(map, mapConfig);

    // Create basemap switcher control if we have basemaps
    if (mapConfig.basemaps.length > 0) {
      const defaultBasemap = mapConfig.defaultBasemap || mapConfig.basemaps[0]?.id || 'vector';
      const basemapControl = new BasemapSwitchControl(
        basemapOptionsFromConfig(mapConfig.basemaps),
        defaultBasemap
      );
      basemapControl.registerBasemapResults(basemapResults);
      map.addControl(basemapControl, 'top-left');
    }

    // Create overlay toggle control if we have overlays
    if (mapConfig.overlays && mapConfig.overlays.length > 0) {
      const overlayOptions: OverlayControlOption[] = mapConfig.overlays.map(o => ({
        id: o.id,
        layerId: overlayLayerMap.get(o.id) || `${o.id}-layer`,
        label: o.label,
        visible: o.visible
      }));
      map.addControl(new OverlayToggleControl(overlayOptions), 'top-left');
    }

    const fg: FeatureCollection = {
      'type': 'FeatureCollection',
      'features': []
    };

    const fb = await getFlatbushManager();
    const resetViewControl = new ResetViewControl(
      defaultCenter,
      defaultZoom,
      fb,
      getSiteInstance(),
      {
        visualizePitch: false,
        visualizeRoll: false,
        showZoom: true,
        showCompass: true
      }
    )
    map.addControl(resetViewControl);

    if (config.showGeolocateControl) {
      map.addControl(
        new GeolocateControl({
          fitBoundsOptions: {
            maxZoom: config.minSearchZoom + 1
          },
          positionOptions: {
            enableHighAccuracy: true
          },
          trackUserLocation: true
        })
      );
    }

    // @ts-expect-error No resetView on window
    window.resetView = resetViewControl.resetView.bind(resetViewControl);
    // @ts-expect-error No selectFeatureAtCoordinates on window
    window.selectFeatureAtCoordinates = (lng: number, lat: number) => selectFeatureAtCoordinates(map, lng, lat);
    // @ts-expect-error No showFeaturePopup on window
    window.showFeaturePopup = (feature: GeoJSON.Feature) => showFeaturePopup(host, feature);
    map.resetViewControl = resetViewControl;

    getSiteInstance().provide('selectionPolygon', {
      current: getSelectionPolygon,
      async update(selectionPolygon: GeoJSON.Polygon | null) {
        await updateSearchParams({ ...(await getSearchParams()), selectionPolygon });
        const sm = await getSearchManager();
        const pagefind = await sm?.getPagefindInstance();
        pagefind?.retriggerSearch();
      }
    });
    await runFeatures({
      map,
      // fb.spatial is loaded after the map, so features reach it through fb when they call
      spatial: {
        idsInBounds: (...args) => fb.spatial!.idsInBounds(...args),
        pointOf: (...args) => fb.spatial!.pointOf(...args),
        nearest: (...args) => fb.spatial!.nearest(...args)
      },
      instance: getSiteInstance(),
      enabled: mapConfig.features,
      addButton: (button) => resetViewControl.addButton(button),
      warn: debugWarn
    });

    if (bounds) {
      map.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]]);
    }

    await addMarkerImage(map);

    // Preload category icons for heritage assets
    // Icons are loaded from Google Material Symbols
    preloadCategoryIcons(map, iconConfig).then(() =>
      preloadSelectedCategoryIcons(map, iconConfig)
    ).catch(e => {
      debugWarn('Failed to preload category icons:', e);
    });

    const source = map.addSource('assets', {
      type: 'geojson',
      data: fg,
    });
    map.addLayer({
      'id': 'asset-boundaries',
      'type': 'fill',
      'source': 'assets',
      'paint': {
        'fill-color': cssVar('--map-boundary-fill-color', '#888888'),
        'fill-opacity': cssNum('--map-boundary-fill-opacity', 0.4)
      },
      'filter': ['==', '$type', 'Polygon']
    });
    if (config.changeMapLayerOnZoom) {
      map.addLayer({
        'id': 'assets-flat',
        'maxzoom': config.minSearchZoom,
        'type': 'circle',
        'source': 'assets',
        'paint': {
          'circle-color': cssVar('--map-asset-flat-circle-color', '#ff8888'),
          'circle-radius': cssNum('--map-asset-flat-circle-radius', 12),
          "circle-stroke-width": cssNum('--map-asset-flat-stroke-width', 1),
          "circle-stroke-color": cssVar('--map-asset-flat-stroke-color', '#fff')
        },
        'layout': {
          'visibility': 'none',
        },
        'filter': ['==', '$type', 'Point']
      });
    }
    map.addLayer({
      'id': 'assets',
      'type': 'symbol',
      'source': 'assets',
      'minzoom': config.changeMapLayerOnZoom ? config.minSearchZoom : 0,
      'layout': {
        // Use category-based icons if available, fallback to default marker
        'icon-image': buildCategoryIconExpression(iconConfig, 'category'),
        'icon-allow-overlap': true,
        'text-allow-overlap': true,
        'text-offset': [cssNum('--map-asset-text-offset-x', 0), cssNum('--map-asset-text-offset-y', 1.25)],
        'text-anchor': 'top'
      },
      'filter': ['==', '$type', 'Point']
    });

    // Selected feature overlay (white pin variant)
    map.addSource(SELECTED_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    });
    map.addLayer({
      'id': SELECTED_LAYER,
      'type': 'symbol',
      'source': SELECTED_SOURCE,
      'layout': {
        'icon-image': buildSelectedCategoryIconExpression(iconConfig, 'category'),
        'icon-allow-overlap': true,
        'text-allow-overlap': true,
        'text-offset': [cssNum('--map-asset-text-offset-x', 0), cssNum('--map-asset-text-offset-y', 1.25)],
        'text-anchor': 'top'
      },
      'filter': ['==', '$type', 'Point']
    });

    map.on('click', 'assets', (e) => resultFunction(host, map, e));
    if (config.changeMapLayerOnZoom) {
      map.on('click', 'assets-flat', (e) => resultFunction(host, map, e));
    }

    // cooperativeGestures blocks single-finger taps from becoming click events,
    // so on touch devices we detect taps manually and query features directly.
    if (isTouch()) {
      const canvas = map.getCanvas();
      let touchStart: { x: number; y: number; time: number } | null = null;
      canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
          touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now() };
        }
      }, { passive: true });
      canvas.addEventListener('touchend', (e) => {
        if (!touchStart || e.changedTouches.length !== 1) { touchStart = null; return; }
        const dx = e.changedTouches[0].clientX - touchStart.x;
        const dy = e.changedTouches[0].clientY - touchStart.y;
        const dt = Date.now() - touchStart.time;
        touchStart = null;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10 || dt > 300) return;
        const rect = canvas.getBoundingClientRect();
        const point: [number, number] = [
          e.changedTouches[0].clientX - rect.left,
          e.changedTouches[0].clientY - rect.top
        ];
        const layers = config.changeMapLayerOnZoom ? ['assets', 'assets-flat'] : ['assets'];
        const features = map.queryRenderedFeatures(point, { layers });
        if (features.length > 0) {
          const lngLat = map.unproject(point);
          resultFunction(host, map, { features, lngLat, point: { x: point[0], y: point[1] } } as any);
        }
      });
    }

    map.on('mouseenter', 'assets', () => {
      map.getCanvas().style.cursor = 'pointer';
    });

    map.on('mouseleave', 'assets', () => {
      map.getCanvas().style.cursor = '';
    });

    resolve(map);
  }

  async addMaps() {
    let geoBounds = await getGeoBounds();

    const maps = document.querySelectorAll<HTMLElement>(".map");
    let foundPrimaryMap: Promise<TargetingMap> | undefined;

    for (const mapElt of maps) {
      const center = JSON.parse(mapElt.dataset.center || '[]');
      const zoom = JSON.parse(mapElt.dataset.zoom || '5');
      const primary = !!mapElt.dataset.primary;
      let mobileZoom: number | undefined;
      if (mapElt.dataset.mobileZoom) {
        try {
          mobileZoom = JSON.parse(mapElt.dataset.mobileZoom);
          if (isNaN(mobileZoom as number)) {
            mobileZoom = undefined;
          }
        } catch (e) {
          console.error(e, 'Could not parse mobile zoom default');
        }
      }
      const touch = isTouch();
      const defaultZoom = touch ? (mobileZoom ?? zoom) : zoom;

      const map = this.addMap(mapElt, center, defaultZoom, geoBounds, touch);
      if (map && (!foundPrimaryMap || primary)) {
        foundPrimaryMap = map;
      }
    }
    if (foundPrimaryMap) {
      foundPrimaryMap.then(map => {
        window.map = map;
        resolvePrimaryMapWith(map);
      });
    } else {
      resolvePrimaryMapWith(undefined); // TODO: handle map load failure
    }
  }

  setMapCover(status: boolean) {
    const cover = document.getElementById("map-cover");
    if (cover) {
      cover.classList.toggle("hidden", !status);
    }
  }
}

// Map getter is now in managers.ts
// MapManager getter is now in managers.ts

document.addEventListener('DOMContentLoaded', async (event) => {
  const mapManagerInstance = new MapManager();
  await mapManagerInstance.addMaps();

  const resetLink = document.getElementById("reset-link") as HTMLElement;
  if (resetLink) {
    resetLink.addEventListener("click", (event) => {
      // @ts-expect-error No resetView on window
      window.resetView();
      event.preventDefault();
    });
  }
  resolveMapManagerWith(mapManagerInstance);
}, { once: true });

document.addEventListener('DOMContentLoaded', async () => {
  // TODO: check if there is a realistic race condition
  const flatbushManager = new FlatbushManager(getSiteInstance(), host);
  const spatialUrl = await host.outputUrl('spatial', '/flatbush.bin');
  if (await flatbushManager.initialize(spatialUrl)) {
    resolveFlatbushManagerWith(flatbushManager);
  } else {
    resolveFlatbushManagerWith(undefined);
  }
});