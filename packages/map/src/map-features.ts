import { LitElement, css } from 'lit';
import { html, unsafeStatic } from 'lit/static-html.js';
import type { ReactiveController } from 'lit';
import { brand } from '@starches/contracts/runtime';
import type { CoreApi } from '@starches/contracts/runtime';
import { consumeInstance } from '@starches/components/context.js';
import { define } from '@starches/components/define.js';
import { structure } from '@starches/components/styles.js';
import type { FlatbushManager } from './flatbush-manager.js';
import type { MapHost } from './host.js';
import { popupFields } from './popup.js';
import type { Bbox } from './spatial.js';

// Re-exported so the bundle defines the count and list elements this one renders.
export { ResultCount } from '@starches/components/result-count.js';
export { ResultList } from '@starches/components/result-list.js';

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
class MapFeaturesController implements ReactiveController {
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
    const { title, description, url } = await popupFields(mapHost, { hash: id });
    return { title, url, excerpt: description };
  }
}

/** The records in the map's current view as links, for people who cannot use the map; Enter on an entry selects it on the map, a second Enter follows its link. */
export class MapFeatures extends LitElement {
  static properties = {
    ids: { attribute: false },
    total: { attribute: false },
    load: { attribute: false },
    heading: {},
    labelAll: { attribute: 'label-all' },
    labelFirstOf: { attribute: 'label-first-of' },
  };
  static styles = [structure, css`h2:focus { outline: none; }`];

  declare ids: string[];
  declare total: number;
  declare load: (id: string) => Promise<Record<string, unknown>>;
  declare heading: string;
  declare labelAll: string;
  declare labelFirstOf: string;

  private controller = new MapFeaturesController(this);
  private selected?: string;

  constructor() {
    super();
    this.ids = [];
    this.total = 0;
    this.load = async () => ({});
    this.heading = 'Places on the map';
    this.labelAll = '{shown} places in this area';
    this.labelFirstOf = 'First {shown} of {total} places in this area';
  }

  /** Moves focus to the heading, so the next Tab reaches the first entry. */
  focusList() {
    this.renderRoot.querySelector<HTMLElement>('h2')?.focus();
  }

  private onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    const item = e.composedPath().find((node): node is HTMLLIElement => node instanceof HTMLLIElement && !!node.dataset.id);
    if (!item || item.dataset.id === this.selected) return;
    e.preventDefault();
    this.selected = item.dataset.id;
    this.controller.select(this.selected!);
  }

  render() {
    const capped = this.ids.length < this.total;
    const count = unsafeStatic(`${brand.elementPrefix}-result-count`);
    const list = unsafeStatic(`${brand.elementPrefix}-result-list`);

    return html`
      <section aria-labelledby="heading">
        <h2 id="heading" tabindex="-1">${this.heading}</h2>
        <${count}
          .shown=${this.ids.length}
          .total=${this.total}
          ?first=${capped}
          label-all=${this.labelAll}
          label-first-of=${this.labelFirstOf}
        ></${count}>
        <${list} .ids=${this.ids} .load=${this.load} @keydown=${this.onKeydown}></${list}>
      </section>
    `;
  }
}

define('map-features', MapFeatures);

type MapFeaturesTag = Record<`${typeof brand.elementPrefix}-map-features`, MapFeatures>;

declare global {
  interface HTMLElementTagNameMap extends MapFeaturesTag {}
}
