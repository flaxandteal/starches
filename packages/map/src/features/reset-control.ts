import { NavigationControl } from 'maplibre-gl';
import type { Map as MLMap, NavigationControlOptions } from 'maplibre-gl';
import type { CoreApi } from '@starches/contracts/runtime';
import type { FlatbushManager } from '../search/flatbush-manager.js';
import type { MapDrawService } from './draw.js';
import { selectFeature } from '../layers/popup.js';

export type TargetingMap = MLMap & { targeting?: number[] | boolean; resetViewControl?: ResetViewControl };

export class ResetViewControl extends NavigationControl {
  defaultLatLng: [number, number];
  defaultZoom: number;
  fb: FlatbushManager;
  _resetButton!: HTMLButtonElement;

  constructor(defaultLatLng: [number, number], defaultZoom: number, fb: FlatbushManager, private instance: CoreApi, private toolbarLabel: string, options?: NavigationControlOptions) {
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
    this._resetButton.setAttribute('aria-label', 'Reset view');
    const resetIcon = document.createElement('span');
    resetIcon.className = 'maplibregl-ctrl-icon';
    this._resetButton.appendChild(resetIcon);

    container.setAttribute('role', 'toolbar');
    container.setAttribute('aria-label', this.toolbarLabel);
    container.setAttribute('aria-orientation', 'vertical');
    container.addEventListener('keydown', this.moveFocus);
    container.addEventListener('focusin', (e) => this.rove(e.target as HTMLButtonElement));
    this.rove(this.buttons()[0]);

    return container;
  }

  private buttons(): HTMLButtonElement[] {
    return [...this._container.querySelectorAll<HTMLButtonElement>('button')].filter((button) => !button.disabled);
  }

  // One button in the tab order; the arrow keys move between the rest.
  private rove(active: HTMLButtonElement | undefined) {
    for (const button of this._container.querySelectorAll('button')) button.tabIndex = button === active ? 0 : -1;
  }

  private moveFocus = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    const buttons = this.buttons();
    if (buttons.length === 0) return;
    let next: HTMLButtonElement;
    if (e.key === 'Home') next = buttons[0];
    else if (e.key === 'End') next = buttons[buttons.length - 1];
    else if (step) next = buttons[(buttons.indexOf(e.target as HTMLButtonElement) + step + buttons.length) % buttons.length];
    else return;
    e.preventDefault();
    next.focus();
  };

  /** Adds a button after the existing ones; the button's `icon` is its CSS class list. */
  addButton({ label, icon, pressed, onClick }: { label: string; icon: string; pressed?: boolean; onClick(): void }) {
    const button = this._createButton(icon, onClick);
    button.tabIndex = -1;
    button.title = label;
    button.setAttribute('aria-label', label);
    if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
    return {
      setPressed(isPressed: boolean) {
        button.classList.toggle('active', isPressed);
        if (button.hasAttribute('aria-pressed')) button.setAttribute('aria-pressed', String(isPressed));
      },
      remove: () => {
        const hadFocusStop = button.tabIndex === 0;
        button.remove();
        if (hadFocusStop) this.rove(this.buttons()[0]);
      }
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
