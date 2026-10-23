import type { Map as MLMap } from 'maplibre-gl';
import type { CoreApi } from '@starches/contracts/runtime';
import type { Spatial } from './spatial.js';
import type { BasemapLoadResult, MapConfig } from './config.js';

export interface MapButton {
  setPressed(pressed: boolean): void;
}

/** What the map page loaded before features run, provided as `mapLoad` for the basemap and overlay controls. */
export interface MapLoadState {
  config: MapConfig;
  basemapResults: BasemapLoadResult[];
  /** Overlay id to the map layer id it drew. */
  overlayLayers: Map<string, string>;
}

export interface MapFeatureContext {
  map: MLMap;
  spatial: Pick<Spatial, 'idsInBounds' | 'pointOf' | 'nearest'>;
  instance: CoreApi;
  options: Record<string, unknown>;
  /** `icon` is the CSS class list that draws the button's icon. */
  addButton(button: { label: string; icon: string; pressed?: boolean; onClick(): void }): MapButton;
}

/** A map feature switched on by config; `setup` may return a function that tears it down. */
export interface MapFeature {
  name: string;
  setup(ctx: MapFeatureContext): void | (() => void) | Promise<void | (() => void)>;
}
