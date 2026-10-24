import type { MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { deserialize as fgbDeserialize } from 'flatgeobuf/lib/mjs/geojson.js';
import type { CoreApi } from '@starches/contracts/runtime';
import type { FlatbushManager } from './flatbush-manager.js';
import type { MapHost } from './host.js';
import type { MapPaint } from './paint.js';
import type { TargetingMap } from './reset-control.js';

export class LayerManager {
  map: Promise<TargetingMap>;
  fb?: FlatbushManager;
  _mapResolve?: (map: TargetingMap) => void;
  registers?: Promise<Map<string, string | boolean> | false>;
  _config?: Record<string, any>;

  constructor(private instance: CoreApi, private host: MapHost, private paint: MapPaint) {
    this.map = new Promise(resolve => { this._mapResolve = resolve; });
  }

  async initialize(map: TargetingMap, fb: FlatbushManager) {
    this.fb = fb;
    this._config = await this.instance.get<Record<string, any>>('config');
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
          registers = new Map(Object.keys(await (await fetch(await this.host.outputUrl('registerFeatures.index', '/fgb/index.json'))).json()).map((key: string) => [key, register === key]));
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
      this.host.debugWarn("Layer missing from fgb", layerName, registers);
      return false;
    }
    const map: TargetingMap = await this.map;
    if (layerName === false || layerName === true) {
      let response
      try {
        response = await fetch(await this.host.outputUrl('registerFeatures', `/fgb/${register}.fgb`, { registry: register }));
      } catch (e) {
        this.host.debugWarn(`Register ${register} fgb missing`, e);
        return false;
      }

      if (!response || !response.body) {
        this.host.debugWarn(`Register ${register} fgb empty response`);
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
          'circle-color': this.paint.registerCircleColor,
          'circle-radius': this.paint.registerCircleRadius,
          "circle-stroke-width": this.paint.registerStrokeWidth,
          "circle-stroke-color": this.paint.registerStrokeColor
        },
        'layout': {
          'visibility': 'none',
        }
      }, this.instance.has('layerOnZoom') ? 'assets-flat' : 'assets');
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
