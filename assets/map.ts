import { Popup, Map as MLMap, NavigationControlOptions, NavigationControl, GeolocateControl, StyleSpecification, MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { deserialize as fgbDeserialize } from 'flatgeobuf/lib/mjs/geojson';
import { makeSearchQuery, getGeoBounds, updateSearchParams, getSearchParams, getSelectionPolygon } from './searchContext';
import { isTouch } from './utils';
import {
  arcgisTransformRequest,
  clipToPolygon,
  filterByPolygon,
  getBasemapLoader,
  loadOverlay,
  mapRegistry,
  runFeatures,
  registerBuiltInBasemaps,
  registerBuiltInOverlays,
  resolveMapConfig as resolveConfig,
} from '@starches/map';
import type { MapConfig, BasemapLoadResult } from '@starches/map';
import type { MapDrawService } from '@starches/map';
import { drawFeature } from '@starches/map/draw.js';
import { registerArcgisBasemaps } from '@starches/map/basemaps/arcgis.js';
import { getConfig } from './managers';
import {
  BasemapSwitchControl,
  OverlayToggleControl,
  basemapOptionsFromConfig,
  OverlayControlOption
} from './map-controls';
import { addMarkerImage } from './map-tools';
import { ensureFlatbushLoaded, FlatbushManager } from './fbwrapper';
import { getSiteInstance, getFlatbushManager, getMap, getSearchManager, resolvePrimaryMapWith, resolveMapManagerWith, IMapManager, ILayerManager } from './managers';
import { loadTemplate } from './handlebar-utils';
import { debug, debugWarn } from './debug';
import { loadManifest, outputUrl } from './manifest';
import { buildIconConfig, preloadCategoryIcons, preloadSelectedCategoryIcons, IconConfig, buildCategoryIconExpression, buildSelectedCategoryIconExpression } from './map-icons';
import { marked } from 'marked';
import { loadFragment } from './pagefind-fragment';

// Search reads this when it runs, so a page without the map bundle never loads the polygon filter.
getSiteInstance().provide('polygonFilter', filterByPolygon);
registerBuiltInBasemaps(getSiteInstance());
registerArcgisBasemaps(getSiteInstance());
registerBuiltInOverlays(getSiteInstance());
mapRegistry(getSiteInstance()).extend('map-feature', drawFeature);

const resolveMapConfig = (raw: any) => resolveConfig(raw, debugWarn);

// Read map layer styles from CSS custom properties (defined in map.css)
const _rootStyle = getComputedStyle(document.documentElement);
const cssVar = (name: string, fallback: string): string =>
  _rootStyle.getPropertyValue(name).trim() || fallback;
const cssNum = (name: string, fallback: number): number => {
  const v = _rootStyle.getPropertyValue(name).trim();
  return v ? parseFloat(v) : fallback;
};

// Load the map dialog template
const mapDialogTemplatePromise = loadTemplate('/templates/map-dialog-template.html');

declare global {
  interface Window {
    map: TargetingMap;
  }
  const bootstrap: {
    Offcanvas: {
      getOrCreateInstance: (el: HTMLElement) => { show: () => void; hide: () => void };
    };
  };
}

type TargetingMap = MLMap & { targeting?: number[] | boolean; resetViewControl?: ResetViewControl };

const SELECTED_SOURCE = 'assets-selected';
const SELECTED_LAYER = 'assets-selected';

/** Update the selected-feature layer with a single feature (or clear it) */
function selectFeature(map: MLMap, feature?: GeoJSON.Feature | null) {
  const source = map.getSource(SELECTED_SOURCE);
  if (!source || !('setData' in source)) return;
  (source as any).setData({
    type: 'FeatureCollection',
    features: feature ? [feature] : []
  });
}

/** Select the nearest asset feature at the given coordinates and return it. */
function selectFeatureAtCoordinates(map: MLMap, lng: number, lat: number): GeoJSON.Feature | null {
  const source = map.getSource('assets');
  if (!source || !('_data' in source)) return null;
  const data = (source as any)._data as FeatureCollection;
  if (!data?.features) return null;

  let best: GeoJSON.Feature | null = null;
  let bestDist = Infinity;
  for (const f of data.features) {
    if (f.geometry.type !== 'Point') continue;
    const [fLng, fLat] = (f.geometry as GeoJSON.Point).coordinates;
    const d = (fLng - lng) ** 2 + (fLat - lat) ** 2;
    if (d < bestDist) { bestDist = d; best = f; }
  }
  if (best && bestDist < 0.0001) {
    selectFeature(map, best);
    return best;
  }
  return null;
}

/** Popup text for a marker; markers drawn from the index carry no title, so it loads from the fragment on open. */
async function popupFields(props: Record<string, any>): Promise<{ title: string; description: string; url: string }> {
  if (props.title || !props.hash) return { title: props.title, description: props.description || '', url: props.url || '#' };
  const fragment = await loadFragment(props.hash);
  return {
    title: fragment.meta.title,
    description: fragment.meta.rawContent ?? '',
    url: (await makeSearchQuery(fragment.url)) || '#',
  };
}

/**
 * Render the dialog/offcanvas/popup for a feature without any click event context.
 * Used by resultFunction (click on map) and by the pagefind "view on map" flow,
 * which fires this after a programmatic flyTo settles.
 */
async function showFeaturePopup(map: TargetingMap, feature: GeoJSON.Feature | null) {
  if (!feature || feature.geometry.type !== 'Point') return;
  const coordinates = (feature.geometry as GeoJSON.Point).coordinates.slice() as [number, number];
  const props = (feature.properties || {}) as Record<string, unknown>;
  const { title, description, url } = await popupFields(props);
  const excerpt = await marked.parse(description.trim());

  const mapDialogTemplate = await mapDialogTemplatePromise;
  if (typeof mapDialogTemplate !== 'function') {
    console.error('Map dialog template failed to load');
    return;
  }
  const renderedHtml = mapDialogTemplate({ title, excerpt, location: coordinates, url });

  if (isTouch()) {
    const offcanvasContent = document.getElementById("map-offcanvas__content");
    if (offcanvasContent) offcanvasContent.innerHTML = renderedHtml;
    const offcanvasEl = document.getElementById("map-offcanvas");
    if (offcanvasEl) {
      const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl);
      offcanvas.show();
    }
  } else {
    new Popup({ maxWidth: '320px' })
      .setLngLat(coordinates)
      .setHTML(renderedHtml)
      .addTo(window.map);
  }
}

async function resultFunction(map: TargetingMap, e: MapMouseEvent & { features?: any[] }) {
  if (!e.features || e.features.length === 0) {
    console.warn('No features found at click location');
    return;
  }

  const feature = e.features[0];
  selectFeature(map, feature);
  const { title, description, url } = await popupFields(feature.properties);
  const excerpt = await marked.parse(description.trim());
  const coordinates: number[] = feature.geometry.coordinates.slice();
  const lngLat = e.lngLat;

  map.stop();
  map.targeting = coordinates;
  const touch = isTouch();

  const mapDialogTemplate = await mapDialogTemplatePromise;
  if (typeof mapDialogTemplate !== 'function') {
    console.error('Map dialog template failed to load');
    return;
  }
  const renderedHtml = mapDialogTemplate({ title, excerpt, location: coordinates, url });

  if (touch) {
    const offcanvasContent = document.getElementById("map-offcanvas__content");
    if (offcanvasContent) {
      offcanvasContent.innerHTML = renderedHtml;
    }

    const offcanvasEl = document.getElementById("map-offcanvas");
    if (offcanvasEl) {
      const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl);
      offcanvas.show();
    }
  } else {
    // (maplibre)
    // Ensure that if the map is zoomed out such that multiple
    // copies of the feature are visible, the popup appears
    // over the copy being pointed to.
    while (Math.abs(lngLat.lng - coordinates[0]) > 180) {
      coordinates[0] += lngLat.lng > coordinates[0] ? 360 : -360;
    }

    new Popup({ maxWidth: '320px' })
      .setLngLat(coordinates as [number, number])
      .setHTML(renderedHtml)
      .addTo(window.map);
  }
}

class ResetViewControl extends NavigationControl {
  defaultLatLng: [number, number];
  defaultZoom: number;
  fb: FlatbushManager;
  _resetButton!: HTMLButtonElement;

  constructor(defaultLatLng: [number, number], defaultZoom: number, fb: FlatbushManager, options?: NavigationControlOptions) {
    super(options);
    this.defaultLatLng = defaultLatLng;
    this.defaultZoom = defaultZoom;
    this.fb = fb;
  }

  onAdd(map: MLMap) {
    const container = super.onAdd(map);

    // Reset view button
    this._resetButton = this._createButton('maplibregl-ctrl-fullscreen', () => this.resetView());
    this._resetButton.title = 'Reset view';
    const resetIcon = document.createElement('span');
    resetIcon.className = 'maplibregl-ctrl-icon';
    this._resetButton.appendChild(resetIcon);

    return container;
  }

  /** Adds a button after the existing ones; the button's `icon` is its CSS class list. */
  addButton({ label, icon, pressed, onClick }: { label: string; icon: string; pressed?: boolean; onClick(): void }) {
    const button = this._createButton(icon, onClick);
    button.title = label;
    button.setAttribute('aria-label', label);
    if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
    return {
      setPressed(isPressed: boolean) {
        button.classList.toggle('active', isPressed);
        if (button.hasAttribute('aria-pressed')) button.setAttribute('aria-pressed', String(isPressed));
      },
      remove: () => button.remove()
    };
  }

  resetView() {
    this.fb && this.fb.setFiltered(false);
    this._map.setCenter(this.defaultLatLng);
    this._map.setZoom(this.defaultZoom);

    // Clear all popups
    const popups = document.querySelectorAll('.maplibregl-popup');
    popups.forEach(popup => popup.remove());

    // Close offcanvas (touch devices)
    const offcanvasEl = document.getElementById('map-offcanvas');
    if (offcanvasEl) {
      const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl);
      offcanvas.hide();
    }

    // Clear map icons/markers by resetting the assets source
    const source = this._map.getSource('assets');
    if (source && 'setData' in source) {
      (source as any).setData({ type: 'FeatureCollection', features: [] });
    }

    // Clear selected feature
    selectFeature(this._map, null);

    // Clear selection polygon
    this.clearDraw();
  };

  clearDraw(skipCallback = false) {
    const instance = getSiteInstance();
    if (instance.has('mapDraw')) instance.get<MapDrawService>('mapDraw').then(draw => draw.clear(skipCallback));
  }
}

class LayerManager implements ILayerManager {
  map: Promise<TargetingMap>;
  fb?: FlatbushManager;
  _mapResolve?: (map: TargetingMap) => void;
  registers?: Promise<Map<string, string | boolean> | false>;
  _config?: Awaited<ReturnType<typeof getConfig>>;

  constructor() {
    this.map = new Promise(resolve => { this._mapResolve = resolve; });
  }

  async initialize(map: TargetingMap, fb: FlatbushManager) {
    this.fb = fb;
    this._config = await getConfig();
    this._mapResolve?.(map);
  }

  async blankExcept(except: string[]) {
    const map = await this.map;
    const registers = await this.registers;
    if (registers && map) {
      for (const [register, layerName] of registers.entries()) {
        if (typeof layerName === 'string' && !except.includes(register)) {
          map.setLayoutProperty(layerName, 'visibility', 'none');
        }
      }
    }
  }

  async ensureRegister(register: string): Promise<boolean | undefined> {
    let registers: Map<string, string | boolean>;
    if (this.registers === undefined) {
      this.registers = new Promise(async resolve => {
        try {
          registers = new Map(Object.keys(await (await fetch(outputUrl(await loadManifest(), 'registerFeatures.index', '/fgb/index.json'))).json()).map((key: string) => [key, register === key]));
        } catch (e) {
          resolve(false);
          return false;
        }
        resolve(registers);
      })
      const r = await this.registers;
      if (r === false) {
        throw Error("Could not load fgb");
      }
      registers = r;
    } else {
      const r = await this.registers;
      if (r === false) {
        // Already errored;
        return false;
      }
      registers = r;
      if (registers.get(register) === true) {
        return undefined;
      }
    }
    let layerName = registers.get(register);
    if (layerName === undefined) {
      debugWarn("Layer missing from fgb", layerName, registers);
      return false;
    }
    const map: TargetingMap = await this.map;
    if (layerName === false || layerName === true) {
      let response
      try {
        response = await fetch(outputUrl(await loadManifest(), 'registerFeatures', `/fgb/${register}.fgb`, { registry: register }));
      } catch (e) {
        debugWarn(`Register ${register} fgb missing`, e);
        return false;
      }

      if (!response || !response.body) {
        debugWarn(`Register ${register} fgb empty response`);
        return false;
      }
      const fc: FeatureCollection = {
        type: "FeatureCollection",
        features: []
      };
      let i = 0;
      for await (const f of fgbDeserialize(response.body)) {
        fc.features.push({
          id: i,
          ...f,
        });
      }
      layerName = `register-${register}`;
      map.addSource(layerName, {
        type: 'geojson',
        data: fc,
      });
      map.addLayer({
        'id': layerName,
        'type': 'circle',
        'source': layerName,
        'paint': {
          'circle-color': cssVar('--map-register-circle-color', '#888888'),
          'circle-radius': cssNum('--map-register-circle-radius', 6),
          "circle-stroke-width": cssNum('--map-register-stroke-width', 10),
          "circle-stroke-color": cssVar('--map-register-stroke-color', 'rgba(0, 0, 0, 0)')
        },
        'layout': {
          'visibility': 'none',
        }
      }, this._config?.changeMapLayerOnZoom ? 'assets-flat' : 'assets');
      map.on('click', layerName, async (e: MapMouseEvent & { features?: any[] }) => {
        if (map.targeting) {
          console.warn("Refusing to search again while still moving to previous tapped location");
        } else if (this._config && map.getZoom() < this._config.minSearchZoom + 1 && this.fb && e.features?.[0]) {
          console.warn("Searching");
          const nearest = await this.fb.nearest(e.lngLat.toArray(), e.features[0].properties.regcode);
          // It is possible that, for example, a result function was hit before nearest was found.
          // previously this was controlled via a if (map.targeting === true) {
          let targeting: [number, number];
          if (nearest) {
            targeting = nearest.geometry.coordinates as [number, number];
          } else {
            targeting = [e.lngLat.lng, e.lngLat.lat];
          }
          map.targeting = targeting;
          // TODO: bubble up nearest to be selected
        }
        if (Array.isArray(map.targeting) && this._config) {
          await map.flyTo({center: map.targeting as [number, number], zoom: this._config.minSearchZoom + 1});
          map.targeting = false;
        }
      });
      registers.set(register, layerName);
    }

    map.setLayoutProperty(layerName, 'visibility', 'visible');
    return true;
  }
}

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
      const lm = new LayerManager();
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
    window.showFeaturePopup = (feature: GeoJSON.Feature) => showFeaturePopup(map, feature);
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

    map.on('click', 'assets', (e) => resultFunction(map, e));
    if (config.changeMapLayerOnZoom) {
      map.on('click', 'assets-flat', (e) => resultFunction(map, e));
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
          resultFunction(map, { features, lngLat, point: { x: point[0], y: point[1] } } as any);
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

  ensureFlatbushLoaded();
}, { once: true });
