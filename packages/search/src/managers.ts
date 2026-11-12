import { getSiteInstance } from '@starches/core/page';
import type { FlatbushManager } from '@starches/map';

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
