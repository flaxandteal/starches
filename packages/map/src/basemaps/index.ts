import type { CoreApi } from '@starches/contracts/runtime';
import type { BasemapConfig, IBasemapLoader } from '../config.js';
import { mapRegistry } from '../features/registry.js';
import { RasterBasemapLoader } from './raster.js';
import { MapLibreStyleBasemapLoader } from './style.js';

export function registerBasemapLoader(instance: CoreApi, loader: IBasemapLoader): void {
  mapRegistry(instance).extend('basemap-loader', loader);
}

export function getBasemapLoader(instance: CoreApi, config: BasemapConfig): IBasemapLoader | undefined {
  const loaders = mapRegistry(instance).extensions('basemap-loader');
  return loaders.find(loader => loader.canLoad(config));
}

export function registerBuiltInBasemaps(instance: CoreApi): void {
  registerBasemapLoader(instance, new RasterBasemapLoader());
  registerBasemapLoader(instance, new MapLibreStyleBasemapLoader());
}
