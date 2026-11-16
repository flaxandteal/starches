/** A record's card from the card store. */
export type Card = Record<string, any>;

/** What the map's helper modules need from the page: search links, cards, build outputs and logging. */
export interface MapHost {
  searchQuery(path: string | null): Promise<string>;
  cards: { get(hash: string): Promise<Card> };
  outputUrl(key: string, fallback: string, values?: Record<string, string>): Promise<string>;
  debugWarn(...args: unknown[]): void;
  debugError(...args: unknown[]): void;
}
