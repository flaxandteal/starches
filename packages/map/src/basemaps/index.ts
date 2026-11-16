import type { CoreApi } from '@starches/contracts/runtime';
import type { BasemapConfig, IBasemapLoader } from '../config.js';
import { mapRegistry } from '../features/registry.js';
import type { ExtensionPoints } from '../features/registry.js';
import { RasterBasemapLoader } from './raster.js';
import { MapLibreStyleBasemapLoader } from './style.js';

type BasemapLoaderPoint = ExtensionPoints['basemap-loader'];

export function registerBasemapLoader(instance: CoreApi, loader: IBasemapLoader): void {
  mapRegistry(instance).extend('basemap-loader', loader as unknown as BasemapLoaderPoint);
}

export function getBasemapLoader(instance: CoreApi, config: BasemapConfig): IBasemapLoader | undefined {
  const loaders = mapRegistry(instance).extensions('basemap-loader') as unknown as IBasemapLoader[];
  return loaders.find(loader => loader.canLoad(config));
}

export function registerBuiltInBasemaps(instance: CoreApi): void {
  registerBasemapLoader(instance, new RasterBasemapLoader());
  registerBasemapLoader(instance, new MapLibreStyleBasemapLoader());
}
