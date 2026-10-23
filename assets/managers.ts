/**
 * Shared managers module to break circular dependencies
 */

import { createSiteInstance } from '@starches/core';
import type { CoreApi, NavigationContext } from '@starches/contracts/runtime';
import { brand } from './generated/brand';

export interface ILayerManager {
    blankExcept(except: string[]): Promise<void>;
    ensureRegister(register: string): Promise<boolean | undefined>;
}

// Map manager types and instances
export interface IMapManager {
  addMaps(): Promise<void>;
  setMapCover(status: boolean): void;
  getLayerManager(): Promise<ILayerManager>;
}

export interface ISearchManager {
  search(term: string): Promise<any>;
  getPagefindInstance(): Promise<any>;
}

export interface SearchParams {
  searchTerm?: string;
  geoBounds?: [number, number, number, number];
  searchFilters?: {[k: string]: string[]};
  /** Optional selection polygon - when set, geoBounds should not be updated by map pan/zoom */
  selectionPolygon?: GeoJSON.Polygon | null;
}

export interface INavigationContext {
  save(context: NavigationContext): void;
  load(): NavigationContext | null;
}

export interface IFlatbushManager {
  bounds: null | [number, number, number, number];
  getFiltered(withMetadata?: boolean): Promise<any>;
  nearest(loc: [number, number], regcode: number | undefined): Promise<any>;
  setFiltered(val: any): void;
}

export interface AssetMetadata {
  resourceinstanceid: string;
  geometry: any;
  location: [number, number] | null;
  title: string;
}

export interface IAssetManager {
  initialize(): Promise<void>;
  loadAssetFromUrl(): Promise<{ asset: any; meta: AssetMetadata }>;
  render(publicView: boolean): Promise<void>;
  getAsset(): { asset: any; meta: AssetMetadata } | null;
}

export class StarchesConfiguration {
  [key: string]: any;
  showGeolocateControl?: boolean;
  minSearchZoom?: number;
  minSearchLength?: number;
  maxMapPoints?: number;
  timeToShowLoadingMs?: number;
  hasSearch?: boolean;
  allowSearchContext?: boolean;
}

declare global {
  interface Window {
    STARCHES_BASE_CONFIGURATION?: string;
    STARCHES_HAS_SEARCH?: boolean;
  }
}

// Each page bundle carries its own copy of this module; the global is what they share.
const instanceKey = Symbol.for(`${brand.slug}:instance`);
const shared = globalThis as unknown as Record<symbol, CoreApi | undefined>;

export function getSiteInstance(): CoreApi {
  return (shared[instanceKey] ??= createSiteInstance());
}

export function resolvePrimaryMapWith(map: any): void {
  getSiteInstance().provide('map', map);
}

export function resolveMapManagerWith(manager: IMapManager): void {
  getSiteInstance().provide('mapManager', manager);
}

export function resolveSearchManagerWith(manager: ISearchManager): void {
  getSiteInstance().provide('searchManager', manager);
}

export function resolveFlatbushManagerWith(manager?: IFlatbushManager): void {
  getSiteInstance().provide('flatbushManager', manager);
}

export function resolveNavigationContextWith(navigation: INavigationContext): void {
  getSiteInstance().provide('navigationContext', navigation);
}

export function resolveAssetManagerWith(manager: IAssetManager): void {
  getSiteInstance().provide('assetManager', manager);
}

export function resolveConfigurationWith(config: StarchesConfiguration): void {
  getSiteInstance().provide('config', config);
}

export function getMap(): Promise<any> {
  return getSiteInstance().get('map');
}

export function getMapManager(): Promise<IMapManager> {
  return getSiteInstance().get('mapManager');
}

export function getSearchManager(): Promise<ISearchManager> {
  return getSiteInstance().get('searchManager');
}

export function getFlatbushManager(): Promise<IFlatbushManager> {
  return getSiteInstance().get('flatbushManager');
}

export function getNavigationContext(): Promise<INavigationContext> {
  return getSiteInstance().get('navigationContext');
}

export function getAssetManager(): Promise<IAssetManager> {
  return getSiteInstance().get('assetManager');
}

export function getConfig(): Promise<StarchesConfiguration> {
  return getSiteInstance().get('config');
}

import './config';
