import type { Map as MLMap } from 'maplibre-gl';
import type { CoreApi } from '@starches/contracts/runtime';
import type { Spatial } from '../search/spatial.js';
import type { BasemapLoadResult, MapConfig } from '../config.js';
import { mapRegistry } from './registry.js';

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

export type RemovableButton = MapButton & { remove(): void };

export interface RunFeaturesOptions {
  map: MLMap;
  spatial: MapFeatureContext['spatial'];
  instance: CoreApi;
  /** Feature name to its options, as in `map.features`. */
  enabled: Record<string, Record<string, unknown>>;
  addButton(button: Parameters<MapFeatureContext['addButton']>[0]): RemovableButton;
  warn?(message: string): void;
}

/** Sets up each enabled, registered map feature (one that throws is skipped with a warning) and returns one teardown that undoes them and removes their buttons. */
export async function runFeatures({ map, spatial, instance, enabled, addButton, warn = console.warn }: RunFeaturesOptions): Promise<() => void> {
  const registered = mapRegistry(instance).extensions('map-feature');
  const teardowns: (() => void)[] = [];
  for (const [name, options] of Object.entries(enabled)) {
    const feature = registered.find((candidate) => candidate.name === name);
    if (!feature) {
      warn(`map: feature "${name}" is enabled but not registered`);
      continue;
    }
    const buttons: RemovableButton[] = [];
    let teardown: void | (() => void);
    try {
      teardown = await feature.setup({
        map,
        spatial,
        instance,
        options,
        addButton(button) {
          const added = addButton(button);
          buttons.push(added);
          return added;
        },
      });
    } catch (error) {
      warn(`map: feature "${name}" failed to set up: ${(error as Error).message}`);
      buttons.forEach((button) => button.remove());
      continue;
    }
    teardowns.push(() => {
      teardown?.();
      buttons.forEach((button) => button.remove());
    });
  }
  return () => teardowns.forEach((teardown) => teardown());
}
