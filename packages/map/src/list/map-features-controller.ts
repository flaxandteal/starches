import type { ReactiveController } from 'lit';
import type { CoreApi } from '@starches/contracts/runtime';
import { consumeInstance } from '@starches/components';
import type { MapHost } from '../element/host.js';
import { popupFields } from '../layers/popup.js';
import type { FlatbushManager } from '../search/flatbush-manager.js';
import type { Bbox } from '../search/spatial.js';
import type { MapFeatures } from './map-features.js';

/** The ids in `bbox` nearest the centre first, so the list stays put while the map does. */
export function idsByDistance(fb: FlatbushManager, bbox: Bbox): string[] {
  const centre = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
  const distance = (id: string) => {
    const point = fb.pointOf(id)?.point;
    return point ? (point[0] - centre[0]) ** 2 + (point[1] - centre[1]) ** 2 : Infinity;
  };
  return [...(fb.spatial?.idsInBounds(bbox) ?? [])].sort((a, b) => distance(a) - distance(b));
}

/** Keeps the element's ids in step with the map's `bounds` and publishes `select` for a chosen entry. */
export class MapFeaturesController implements ReactiveController {
  private instance: ReturnType<typeof consumeInstance>;
  private run = 0;
  private stop?: () => void;

  constructor(private host: MapFeatures) {
    this.instance = consumeInstance(host);
    host.addController(this);
  }

  hostConnected() {
    const instance = this.instance.value;
    if (instance) void this.start(instance, ++this.run);
  }

  hostDisconnected() {
    this.run++;
    this.stop?.();
    this.stop = undefined;
  }

  select(id: string) {
    this.instance.value?.emit('select', id);
  }

  private async start(instance: CoreApi, run: number) {
    const mapHost = await instance.get<MapHost>('mapHost');
    const config = await instance.get<Record<string, any>>('config');
    const fb = await instance.get<FlatbushManager | undefined>('flatbushManager');
    if (run !== this.run || !fb) return;

    const limit = config.maxMapPoints ?? Infinity;
    this.host.load = (id) => this.card(mapHost, id);
    const show = (bbox: Bbox) => {
      const ids = idsByDistance(fb, bbox);
      this.host.total = ids.length;
      this.host.ids = ids.slice(0, limit);
    };
    this.stop = instance.on('bounds', show);
    if (fb.bounds) show(fb.bounds);
  }

  private async card(mapHost: MapHost, id: string) {
    const { description, ...fields } = await popupFields(mapHost, { hash: id });
    return { ...fields, excerpt: description };
  }
}
