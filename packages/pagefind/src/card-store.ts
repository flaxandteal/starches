import type { BuildManifest } from '@starches/contracts';

/** A record's card as the builder wrote it: its title, link, slug and the model's card fields. */
export type Card = Record<string, any>;

export interface CardStore {
  get(hash: string): Promise<Card>;
}

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

/** Reads cards by Pagefind hash from the manifest's card store: one file once, or each shard once; calls share fetches. */
export function createCardStore(options: { manifest: BuildManifest | null | Promise<BuildManifest | null>; fetch: Fetch }): CardStore {
  const files = new Map<string, Promise<Record<string, Card>>>();

  function load(path: string): Promise<any> {
    let file = files.get(path);
    if (!file) {
      file = options.fetch(`/${path}`).then((response) => {
        if (!response.ok) throw new Error(`${path} returned ${response.status}`);
        return response.json();
      }).catch((e) => {
        files.delete(path);
        throw e;
      });
      files.set(path, file);
    }
    return file;
  }

  async function get(hash: string): Promise<Card> {
    const outputs = (await options.manifest)?.outputs.cards;
    if (!outputs) throw new Error('The build manifest names no card store');
    let path = outputs.path;
    if (outputs.store === 'sharded') {
      const shard = (await load(outputs.index!))[hash];
      path = outputs.path.replace('{shard}', String(shard));
    }
    const card = (await load(path))[hash];
    if (!card) throw new Error(`No card for ${hash}`);
    return card;
  }

  return { get };
}
