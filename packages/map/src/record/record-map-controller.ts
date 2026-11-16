import { Map as MLMap, type FillLayerSpecification } from 'maplibre-gl';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { consumeInstance, type AssetRecord } from '@starches/components';
import { addMarkerImage } from '../layers/marker-image.js';

/** `map.record` in site config: the record map's look. */
export interface RecordMapOptions {
  style: string;
  zoom: number;
  pitch: number;
}

export const recordMapDefaults: RecordMapOptions = { style: 'https://tiles.openfreemap.org/styles/bright', zoom: 16, pitch: 20 };

export type LocatedRecord = Pick<AssetRecord, 'geometry'> & { location: [number, number] };

export function hasLocation(record: Pick<AssetRecord, 'location'>): record is LocatedRecord {
  const { location } = record;
  return Boolean(location && !isNaN(location[0]) && !isNaN(location[1]));
}

/** A map centred on the record, with its shape and a marker at its location. */
export function addRecordToMap(container: HTMLElement, record: LocatedRecord, options: RecordMapOptions): MLMap {
  const location = record.location;
  const geometry = record.geometry as any;
  const map = new MLMap({
    style: options.style,
    pitch: options.pitch,
    bearing: 0,
    container,
    center: location,
    zoom: options.zoom
  });
  map.on('load', async () => {
    await addMarkerImage(map);
    map.addSource('assets', {
      type: 'geojson',
      data: geometry,
    });
    map.addSource('assets-marker', {
      type: 'geojson',
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          "type": "Point",
          "coordinates": location,
        }
      }
    });
    let paint: FillLayerSpecification['paint'] = {
      'fill-color': '#a88',
      'fill-opacity': 0.8,
    };
    if (geometry.type === "FeatureCollection" && geometry.features.length == 1) {
      const feature = geometry.features[0];
      if (feature.properties && feature.properties.type === 'Grid Square') {
        paint = {
          'fill-color': 'rgba(255, 255, 255, 0.1)',
          'fill-outline-color': '#aa4444',
          'fill-opacity': 0.4
        }
      }
    }
    map.addLayer({
      'id': '3d-buildings',
      'source': 'openmaptiles',
      'source-layer': 'building',
      'filter': [
        "!",
        ["to-boolean",
          ["get", "hide_3d"]
        ]
      ],
      'type': 'fill-extrusion',
      'minzoom': 13,
      'paint': {
        'fill-extrusion-color': 'lightgray',
        'fill-extrusion-opacity': 0.5,
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          13,
          0,
          16,
          ['get', 'render_height']
        ],
        'fill-extrusion-base': ['case',
          ['>=', ['get', 'zoom'], 16],
          ['get', 'render_min_height'], 0
        ]
      }
    });
    map.addLayer({
      'id': 'asset-boundaries',
      'type': 'fill',
      'source': 'assets',
      'paint': paint,
      'filter': ['==', '$type', 'Polygon']
    });
    map.addLayer({
      'id': 'assets-marker',
      'type': 'symbol',
      'source': 'assets-marker',
      'layout': {
        'icon-image': 'marker-new',
        'text-offset': [0, 1.25],
        'text-anchor': 'top'
      },
      'filter': ['==', '$type', 'Point']
    });
  });
  return map;
}

interface RecordMapHost extends ReactiveControllerHost, HTMLElement {
  readonly shown: LocatedRecord & Pick<AssetRecord, 'id'> | undefined;
}

/** Draws the host's record once it is shown, with `map.record` from site config over the defaults, and removes the map when the host leaves the page. */
export class RecordMapController implements ReactiveController {
  map?: MLMap;
  private drawn?: string;
  private instance: ReturnType<typeof consumeInstance>;

  constructor(private host: RecordMapHost) {
    this.instance = consumeInstance(host);
    host.addController(this);
  }

  // Navigation replaces the record object without changing the record, so the map is redrawn only for a new id.
  hostUpdated(): void {
    const record = this.host.shown;
    const instance = this.instance.value;
    if (!record || !instance || record.id === this.drawn) return;
    this.drawn = record.id;
    void this.draw(instance, record);
  }

  hostDisconnected(): void {
    this.map?.remove();
    this.map = undefined;
    this.drawn = undefined;
  }

  private async draw(instance: NonNullable<typeof this.instance.value>, record: LocatedRecord & Pick<AssetRecord, 'id'>): Promise<void> {
    const config = await instance.get<Record<string, any>>('config');
    if (record.id !== this.drawn) return;
    this.map?.remove();
    this.map = addRecordToMap(this.host.querySelector<HTMLElement>('.record-map')!, record, { ...recordMapDefaults, ...config.map?.record });
  }
}
