export interface Fragment {
  url: string;
  content?: string;
  meta: Record<string, any>;
}

/** What the map's helper modules need from the page: search links, fragments, build outputs and logging. */
export interface MapHost {
  searchQuery(path: string | null): Promise<string>;
  loadFragment(hash: string): Promise<Fragment>;
  outputUrl(key: string, fallback: string, values?: Record<string, string>): Promise<string>;
  debugWarn(...args: unknown[]): void;
  debugError(...args: unknown[]): void;
}
