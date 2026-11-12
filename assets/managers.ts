/**
 * Shared managers module to break circular dependencies
 */

import { siteInstance } from '@starches/core';
import type { CoreApi, NavigationContext } from '@starches/contracts/runtime';
import type { FlatbushManager } from '@starches/map/flatbush-manager.js';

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

export class StarchesConfiguration {
  [key: string]: any;
  // Always set: the config normaliser fills their defaults.
  minSearchZoom!: number;
  minSearchLength!: number;
  maxMapPoints!: number;
  hasSearch?: boolean;
  allowSearchContext?: boolean;
}

declare global {
  interface Window {
    STARCHES_BASE_CONFIGURATION?: string;
    STARCHES_HAS_SEARCH?: boolean;
  }
}

export function getSiteInstance(): CoreApi {
  return siteInstance();
}

// Quartz's own config.ts override imports this.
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

export function getFlatbushManager(): Promise<FlatbushManager | undefined> {
  return getSiteInstance().get('flatbushManager');
}

export function getNavigationContext(): Promise<INavigationContext> {
  return getSiteInstance().get('navigationContext');
}

export function getConfig(): Promise<StarchesConfiguration> {
  return getSiteInstance().get('config');
}

import './config';
