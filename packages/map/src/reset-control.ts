import { NavigationControl } from 'maplibre-gl';
import type { Map as MLMap, NavigationControlOptions } from 'maplibre-gl';
import type { CoreApi } from '@starches/contracts/runtime';
import type { FlatbushManager } from './flatbush-manager.js';
import type { MapDrawService } from './draw.js';
import { selectFeature } from './popup.js';

export type TargetingMap = MLMap & { targeting?: number[] | boolean; resetViewControl?: ResetViewControl };

export class ResetViewControl extends NavigationControl {
  defaultLatLng: [number, number];
  defaultZoom: number;
  fb: FlatbushManager;
  _resetButton!: HTMLButtonElement;

  constructor(defaultLatLng: [number, number], defaultZoom: number, fb: FlatbushManager, private instance: CoreApi, options?: NavigationControlOptions) {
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
    const instance = this.instance;
    if (instance.has('mapDraw')) instance.get<MapDrawService>('mapDraw').then(draw => draw.clear(skipCallback));
  }
}
