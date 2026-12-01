import { Map as MLMap } from 'maplibre-gl';
import type { ExpressionSpecification, FilterSpecification, StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type { ReactiveController } from 'lit';
import type { CoreApi } from '@starches/contracts/runtime';
import { consumeInstance, reducedMotion } from '@starches/components';
import { arcgisTransformRequest } from '../basemaps/arcgis-request.js';
import { getBasemapLoader, registerBuiltInBasemaps } from '../basemaps/index.js';
import { resolveMapConfig } from '../config.js';
import type { BasemapLoadResult, MapConfig } from '../config.js';
import type { SelectionPolygonService } from '../features/draw.js';
import type { MapLoadState } from '../features/feature.js';
import { runFeatures } from '../features/feature.js';
import { basemapSwitcherFeature } from '../features/basemap-switcher.js';
import { CLUSTER_LAYER, CLUSTER_SOURCE, addClusterLayers, clusterFeature, expandCluster } from '../features/cluster.js';
import type { ClusterService } from '../features/cluster.js';
import { geolocateFeature } from '../features/geolocate.js';
import { layerOnZoomFeature } from '../features/layer-on-zoom.js';
import type { LayerOnZoomService } from '../features/layer-on-zoom.js';
import { overlayTogglesFeature } from '../features/overlay-toggles.js';
import { FlatbushManager } from '../search/flatbush-manager.js';
import type { MapHost } from './host.js';
import { buildIconConfig, preloadCategoryIcons, preloadSelectedCategoryIcons, buildCategoryIconExpression, buildSelectedCategoryIconExpression } from '../layers/icons.js';
import type { IconConfig } from '../layers/icons.js';
import { LayerManager } from '../layers/layer-manager.js';
import type { MapElement } from './map-element.js';
import { addMarkerImage } from '../layers/marker-image.js';
import { loadOverlay, registerBuiltInOverlays } from '../layers/overlays.js';
import { readPaint } from '../layers/paint.js';
import type { MapPaint } from '../layers/paint.js';
import { SELECTED_LAYER, SELECTED_SOURCE, resultFunction, selectFeature, selectFeatureAtCoordinates, showFeaturePopup, type Selection } from '../layers/popup.js';
import { pulseImage } from '../layers/motion.js';
import { mapRegistry } from '../features/registry.js';
import { ResetViewControl } from '../features/reset-control.js';
import type { TargetingMap } from '../features/reset-control.js';
import { isTouch } from '../features/touch.js';
import { clipToPolygon } from '../search/viewport.js';

/** What the map page provides as `mapHost`: the helpers' host, plus the bounds saved in the page URL. */
export interface MapPageHost extends MapHost {
  geoBounds(): Promise<[number, number, number, number] | undefined>;
}

interface SearchManager {
  retriggerSearch(): Promise<void>;
}

const fallbackStyle: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f0f0f0' } }]
};

const registered = new WeakSet<CoreApi>();
const indexed = new WeakSet<CoreApi>();

/** Loads the spatial index once per instance and provides it as `flatbushManager`, or undefined when it fails. */
async function provideSpatialIndex(instance: CoreApi, host: MapHost) {
  if (indexed.has(instance)) return;
  indexed.add(instance);
  const flatbushManager = new FlatbushManager(instance, host);
  const spatialUrl = await host.outputUrl('spatial', '/flatbush.bin');
  instance.provide('flatbushManager', (await flatbushManager.initialize(spatialUrl)) ? flatbushManager : undefined);
}

// The map page registers the loaders and features that need site-provided libraries (ArcGIS, draw) itself.
function registerBuiltIns(instance: CoreApi) {
  if (registered.has(instance)) return;
  registered.add(instance);
  registerBuiltInBasemaps(instance);
  registerBuiltInOverlays(instance);
  for (const feature of [basemapSwitcherFeature, overlayTogglesFeature, geolocateFeature, layerOnZoomFeature, clusterFeature]) {
    mapRegistry(instance).extend('map-feature', feature);
  }
}

async function loadBasemapsFromConfig(
  instance: CoreApi,
  map: MLMap,
  config: MapConfig,
  insertBefore?: string
): Promise<BasemapLoadResult[]> {
  const results: BasemapLoadResult[] = [];
  const defaultBasemap = config.defaultBasemap ?? config.basemaps[0]?.id;

  for (const basemap of config.basemaps) {
    const loader = getBasemapLoader(instance, basemap.config);
    if (!loader) {
      console.warn(`No loader found for basemap type: ${basemap.config.type}`);
      continue;
    }

    try {
      const result = await loader.load(map, basemap.id, basemap.config, insertBefore);
      results.push(result);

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

async function loadOverlaysFromConfig(
  instance: CoreApi,
  map: MLMap,
  config: MapConfig
): Promise<Map<string, string>> {
  const layerIdMap = new Map<string, string>();

  if (!config.overlays) return layerIdMap;

  for (const overlay of config.overlays) {
    try {
      const { layerId } = await loadOverlay(instance, map, overlay);
      layerIdMap.set(overlay.id, layerId);
    } catch (e) {
      console.warn(`Failed to load overlay ${overlay.id}:`, e);
    }
  }

  return layerIdMap;
}

export const DEFAULT_MOVE_SEARCH_MS = 150;

/** Runs `search` at most once per `ms` while `move` is called (first call at once, last call after the wait); `end` runs it now and drops any waiting call. */
export function throttleSearch(search: () => unknown, ms: number) {
  let lastRun = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function run() {
    clearTimeout(timer);
    timer = undefined;
    lastRun = Date.now();
    search();
  }
  return {
    move() {
      const wait = lastRun + ms - Date.now();
      if (wait <= 0) run();
      else timer ??= setTimeout(run, wait);
    },
    end: run,
  };
}

async function updateBounds(instance: CoreApi, map: TargetingMap) {
  const mapBounds = map.getBounds();
  const fb = await instance.get<FlatbushManager | undefined>('flatbushManager');

  if (fb && (await fb.getFiltered()) === false) {
    fb.setFiltered(null);
  } else if (fb) {
    const sw = mapBounds.getSouthWest();
    const ne = mapBounds.getNorthEast();
    const selection = await instance.get<SelectionPolygonService>('selectionPolygon');
    const clipped = clipToPolygon([sw.lng, sw.lat, ne.lng, ne.lat], await selection.current());
    if (clipped === 'empty') {
      fb.setFiltered(new Set());
    } else {
      fb.filter(clipped);
    }
  }

  const sm = await instance.get<SearchManager | undefined>('searchManager');
  void sm?.retriggerSearch();
}

async function createLayerManager(instance: CoreApi, host: MapHost, paint: MapPaint): Promise<LayerManager | undefined> {
  const lm = new LayerManager(instance, host, paint);
  // Only the primary map gets register layers.
  const map = await instance.get<TargetingMap>('map');
  const fb = await instance.get<FlatbushManager>('flatbushManager');
  const sm = await instance.get<SearchManager | undefined>('searchManager');
  if (!sm) return undefined;
  lm.initialize(map, fb);
  return lm;
}

function setMapCover(status: boolean) {
  const cover = document.getElementById("map-cover");
  if (cover) {
    cover.classList.toggle("hidden", !status);
  }
}

const SELECTED_PULSE = 'assets-selected-pulse';

/** Adds the asset source, the boundary and point layers, and the selected-marker layer with its pulsing ring. */
export function addAssetLayers(map: MLMap, iconConfig: IconConfig, paint: MapPaint, layerOnZoom: LayerOnZoomService | undefined, cluster: ClusterService | undefined) {
  const fg: FeatureCollection = {
    'type': 'FeatureCollection',
    'features': []
  };
  map.addSource('assets', {
    type: 'geojson',
    data: fg,
  });
  map.addLayer({
    'id': 'asset-boundaries',
    'type': 'fill',
    'source': 'assets',
    'paint': {
      'fill-color': paint.boundaryFillColor,
      'fill-opacity': paint.boundaryFillOpacity
    },
    'filter': ['==', '$type', 'Polygon']
  });
  if (cluster) addClusterLayers(map, cluster, paint);
  const pointSource = cluster ? CLUSTER_SOURCE : 'assets';
  const pointFilter: FilterSpecification = cluster ? ['all', ['==', '$type', 'Point'], ['!has', 'point_count']] : ['==', '$type', 'Point'];
  if (layerOnZoom) {
    map.addLayer({
      'id': 'assets-flat',
      'maxzoom': layerOnZoom.minZoom,
      'type': 'circle',
      'source': pointSource,
      'paint': {
        'circle-color': paint.assetFlatCircleColor,
        'circle-radius': paint.assetFlatCircleRadius,
        "circle-stroke-width": paint.assetFlatStrokeWidth,
        "circle-stroke-color": paint.assetFlatStrokeColor
      },
      'layout': {
        'visibility': 'none',
      },
      'filter': pointFilter
    });
  }
  map.addLayer({
    'id': 'assets',
    'type': 'symbol',
    'source': pointSource,
    'minzoom': layerOnZoom?.minZoom ?? 0,
    'layout': {
      'icon-image': buildCategoryIconExpression(iconConfig, 'category') as ExpressionSpecification,
      'icon-allow-overlap': true,
      'text-allow-overlap': true,
      'text-offset': [paint.assetTextOffsetX, paint.assetTextOffsetY],
      'text-anchor': 'top'
    },
    'filter': pointFilter
  });

  map.addSource(SELECTED_SOURCE, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] }
  });
  // MapLibre's flyTo and easeTo already jump under reduced motion, so only our own pulse checks.
  if (!reducedMotion()) {
    map.addImage(SELECTED_PULSE, pulseImage(map, paint.markerPulseColor), { pixelRatio: 2 });
    map.addLayer({
      'id': SELECTED_PULSE,
      'type': 'symbol',
      'source': SELECTED_SOURCE,
      'layout': {
        'icon-image': SELECTED_PULSE,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true
      },
      'filter': ['==', '$type', 'Point']
    });
  }
  map.addLayer({
    'id': SELECTED_LAYER,
    'type': 'symbol',
    'source': SELECTED_SOURCE,
    'layout': {
      'icon-image': buildSelectedCategoryIconExpression(iconConfig, 'category') as ExpressionSpecification,
      'icon-allow-overlap': true,
      'text-allow-overlap': true,
      'text-offset': [paint.assetTextOffsetX, paint.assetTextOffsetY],
      'text-anchor': 'top'
    },
    'filter': ['==', '$type', 'Point']
  });
}

// cooperativeGestures blocks single-finger taps from becoming click events,
// so on touch devices we detect taps manually and query features directly.
function addTouchTaps(map: TargetingMap, host: MapHost, layerOnZoom: LayerOnZoomService | undefined, cluster: ClusterService | undefined, selection: Selection) {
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
    const layers = layerOnZoom?.layers ?? ['assets'];
    const features = map.queryRenderedFeatures(point, { layers: cluster ? [CLUSTER_LAYER, ...layers] : layers });
    if (features[0]?.layer.id === CLUSTER_LAYER) {
      void expandCluster(map, features[0]);
    } else if (features.length > 0) {
      const lngLat = map.unproject(point);
      resultFunction(host, map, { features, lngLat, point: { x: point[0], y: point[1] } } as any, selection);
    }
  });
}

/** Owns the element's MapLibre map: creates it on connect, loads config, layers and features, and removes it all on disconnect. */
export class MapController implements ReactiveController {
  map?: TargetingMap;
  private instance: ReturnType<typeof consumeInstance>;
  private run = 0;
  private teardown?: () => void;
  private stopSelect?: () => void;

  constructor(private host: MapElement) {
    this.instance = consumeInstance(host);
    host.addController(this);
  }

  hostConnected() {
    const instance = this.instance.value;
    if (instance) void this.start(instance, ++this.run);
  }

  hostDisconnected() {
    this.run++;
    this.teardown?.();
    this.teardown = undefined;
    this.stopSelect?.();
    this.stopSelect = undefined;
    this.map?.remove();
    this.map = undefined;
  }

  private async start(instance: CoreApi, run: number) {
    registerBuiltIns(instance);
    const config = await instance.get<Record<string, any>>('config');
    const host = await instance.get<MapPageHost>('mapHost');
    void provideSpatialIndex(instance, host);
    const bounds = await host.geoBounds();
    await this.host.updateComplete;
    if (run !== this.run) return;

    const mapConfig = resolveMapConfig(config.map, host.debugWarn);
    const paint = readPaint(this.host);
    let layerManager: Promise<LayerManager | undefined> | undefined;
    instance.provide('mapManager', {
      setMapCover,
      getLayerManager: () => (layerManager ??= createLayerManager(instance, host, paint)),
    });

    const touch = isTouch();
    const { center, zoom, mobileZoom } = this.host;
    const defaultZoom = touch && mobileZoom !== undefined && !Number.isNaN(mobileZoom) ? mobileZoom : zoom;
    const pitch = mapConfig.pitch || 0;
    const map: TargetingMap = new MLMap({
      style: fallbackStyle,
      pitch,
      bearing: 0,
      fadeDuration: 0,
      container: this.host.querySelector<HTMLElement>('.map')!,
      center,
      zoom: defaultZoom,
      cooperativeGestures: touch,
      transformRequest: arcgisTransformRequest,
      ...mapConfig.options,
    } as any);
    this.map = map;

    if (!pitch && mapConfig.options.dragRotate === undefined) map.dragRotate.disable();
    if (!pitch && mapConfig.options.touchZoomRotate === undefined) map.touchZoomRotate.disableRotation();
    map.targeting = false;

    const search = throttleSearch(async () => {
      const primary = await instance.get<TargetingMap>('map');
      await updateBounds(instance, primary);
      primary.targeting = false;
    }, config.map?.moveSearchMs ?? DEFAULT_MOVE_SEARCH_MS);
    map.on('move', search.move);
    map.on('moveend', search.end);

    await new Promise((resolve) => map.once('load', resolve));
    if (run !== this.run) return;
    await this.onMapLoad(instance, host, map, config, mapConfig, paint, defaultZoom, bounds, run);
  }

  private async onMapLoad(instance: CoreApi, host: MapHost, map: TargetingMap, config: Record<string, any>, mapConfig: MapConfig, paint: MapPaint, defaultZoom: number, bounds: [number, number, number, number] | undefined, run: number) {
    const iconConfig = buildIconConfig(config.map?.icons, paint);

    // Load basemaps - don't pass insertBefore so they go on top of the background layer
    // (passing 'background' as insertBefore would put raster basemaps BELOW the background)
    const basemapResults = await loadBasemapsFromConfig(instance, map, mapConfig);
    const overlayLayerMap = await loadOverlaysFromConfig(instance, map, mapConfig);
    instance.provide('mapLoad', { config: mapConfig, basemapResults, overlayLayers: overlayLayerMap } satisfies MapLoadState);

    const fb = await instance.get<FlatbushManager>('flatbushManager');
    if (run !== this.run) return;
    let selected: string | null = null;
    const selection: Selection = {
      select: (id) => instance.emit('select', id),
      release: (id) => {
        if (selected === id) instance.emit('select', null);
      },
    };

    const resetViewControl = new ResetViewControl(
      this.host.center,
      defaultZoom,
      fb,
      instance,
      this.host.toolbarLabel,
      {
        visualizePitch: false,
        visualizeRoll: false,
        showZoom: true,
        showCompass: true
      }
    );
    map.addControl(resetViewControl);

    // @ts-expect-error No resetView on window
    window.resetView = resetViewControl.resetView.bind(resetViewControl);
    // @ts-expect-error No selectFeatureAtCoordinates on window
    window.selectFeatureAtCoordinates = (lng: number, lat: number) => selectFeatureAtCoordinates(map, lng, lat);
    // @ts-expect-error No showFeaturePopup on window
    window.showFeaturePopup = (feature: GeoJSON.Feature) => showFeaturePopup(host, feature, selection);
    map.resetViewControl = resetViewControl;

    const teardown = await runFeatures({
      map,
      // fb.spatial is loaded after the map, so features reach it through fb when they call
      spatial: {
        idsInBounds: (...args) => fb.spatial!.idsInBounds(...args),
        pointOf: (...args) => fb.spatial!.pointOf(...args),
        nearest: (...args) => fb.spatial!.nearest(...args)
      },
      instance,
      enabled: mapConfig.features,
      addButton: (button) => resetViewControl.addButton(button),
      warn: host.debugWarn
    });
    if (run !== this.run) {
      teardown();
      return;
    }
    this.teardown = teardown;

    const layerOnZoom = instance.has('layerOnZoom') ? await instance.get<LayerOnZoomService>('layerOnZoom') : undefined;
    const cluster = instance.has('cluster') ? await instance.get<ClusterService>('cluster') : undefined;

    if (bounds) {
      // Bounds come from the URL; a latitude past 90 still throws, and must not stop the layers below.
      try {
        map.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]]);
      } catch (e) {
        host.debugWarn('Ignoring geoBounds the map cannot fit:', bounds, e);
      }
    }

    await addMarkerImage(map);
    if (run !== this.run) return;

    preloadCategoryIcons(map, iconConfig).then(() =>
      preloadSelectedCategoryIcons(map, iconConfig)
    ).catch(e => {
      host.debugWarn('Failed to preload category icons:', e);
    });

    addAssetLayers(map, iconConfig, paint, layerOnZoom, cluster);

    map.on('click', 'assets', (e) => resultFunction(host, map, e, selection));
    if (layerOnZoom) {
      map.on('click', 'assets-flat', (e) => resultFunction(host, map, e, selection));
    }
    if (isTouch()) addTouchTaps(map, host, layerOnZoom, cluster, selection);

    map.on('mouseenter', 'assets', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'assets', () => {
      map.getCanvas().style.cursor = '';
    });

    // A chosen id (from the feature list, a card or a marker) is highlighted and centred without moving focus.
    this.stopSelect = instance.on('select', (id) => {
      selected = id;
      const found = id === null ? undefined : fb?.pointOf(id);
      selectFeature(map, found && { type: 'Feature', geometry: { type: 'Point', coordinates: found.point }, properties: { category: found.category } });
      if (found) map.easeTo({ center: found.point });
    });

    const primaryOnPage = document.querySelector(`${this.host.localName}[primary]`);
    if ((this.host.primary || !primaryOnPage) && !instance.has('map')) {
      window.map = map;
      instance.provide('map', map);
    }
  }
}
