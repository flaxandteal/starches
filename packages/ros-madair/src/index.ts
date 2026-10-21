import type { Relations } from '@starches/contracts';

export interface DiscoveredMeta {
  id: string;
  name: string;
  slug: string;
  graphId: string;
}

export interface Relation {
  predicate: string;
  resourceId: string;
  slug: string;
  name: string;
  direction: 'outgoing' | 'incoming';
  graphId?: string;
  modelName?: string;
}

export interface ModelResource {
  resourceId: string;
  name: string;
  slug: string;
  model?: string;
}

export interface ModelResourceSearch {
  graphId: string;
  /** Total resources across this model's pages (from page_meta resource_count). */
  totalResources: number;
  /** Number of (non-shadow) pages for this model. */
  pageCount: number;
  /** Pages whose resources have been loaded so far. */
  loadedPages: number;
  /** Whether more pages remain to load. */
  hasMore: boolean;
  /** Load the next page's resources: one header probe + one meta range fetch. */
  loadNext(): Promise<ModelResource[]>;
}

/** The v1 engine module: `default()` initialises it and `SparqlStore` is the store class. */
export interface EngineModule {
  default(): Promise<unknown>;
  SparqlStore: new (indexBaseUrl: string) => any;
}

export interface RosMadairOptions {
  /** URL of the engine's JS module (wasm-pack --target web output). */
  wasmModule: string;
  /** Base URL for index files (summary.bin, dictionary.bin, etc.). */
  indexBaseUrl: string;
  /** RDF base URI used when building the index. */
  rdfBaseUri: string;
  /** Called with metadata discovered from page files. */
  onMetaDiscovered?: (resources: DiscoveredMeta[]) => void;
  /** Replaces the dynamic import of `wasmModule`; for tests. */
  loadEngine?: () => Promise<EngineModule>;
}

export interface RosMadairRelations {
  related(id: string): Promise<Relation[]>;
  modelResources(graphId: string): Promise<ModelResourceSearch>;
  query: Relations['query'];
}

interface SummaryQuad {
  pred_uri: string;
  page_o: number;
}

interface PageRecord {
  subject: string;
  object: string | null;
  subject_id: number;
  object_val: number;
}

interface PageMeta {
  page_id: number;
}

export function createRelations(options: RosMadairOptions): RosMadairRelations {
  const { indexBaseUrl, rdfBaseUri } = options;
  const loadEngine =
    options.loadEngine ?? (() => import(/* @vite-ignore */ options.wasmModule) as Promise<EngineModule>);

  let storePromise: Promise<any> | null = null;

  function getStore(): Promise<any> {
    if (!storePromise) {
      storePromise = (async () => {
        const wasm = await loadEngine();
        await wasm.default();
        const store = new wasm.SparqlStore(indexBaseUrl);
        await store.loadSummary(indexBaseUrl);
        return store;
      })();
    }
    return storePromise;
  }

  async function modelResources(graphId: string): Promise<ModelResourceSearch> {
    const store = await getStore();

    const pages: Array<{ page_id: number; graph_id: string; resource_count?: number; is_shadow?: boolean }> =
      JSON.parse(store.pageMetaJson());
    const modelPages = pages.filter((p) => p.graph_id === graphId && !p.is_shadow);
    const totalResources = modelPages.reduce((n, p) => n + (p.resource_count || 0), 0);

    let cursor = 0;
    const seen = new Set<string>();

    const search: ModelResourceSearch = {
      graphId,
      totalResources,
      pageCount: modelPages.length,
      loadedPages: 0,
      hasMore: modelPages.length > 0,
      async loadNext(): Promise<ModelResource[]> {
        if (cursor >= modelPages.length) {
          search.hasMore = false;
          return [];
        }
        const page = modelPages[cursor++];

        let metas: Array<{ uri?: string; name?: string; slug?: string; model?: string }> = [];
        try {
          // loadResourceMeta takes &mut self in WASM: never call concurrently.
          metas = JSON.parse(await store.loadResourceMeta(page.page_id));
        } catch (e) {
          console.warn('[model-search] loadResourceMeta failed for page', page.page_id, e);
        }

        const out: ModelResource[] = [];
        for (const m of metas) {
          const uri = m.uri || '';
          const resourceId = uri.includes('/resource/') ? uri.split('/resource/').pop()! : uri;
          if (!resourceId || seen.has(resourceId)) continue;
          seen.add(resourceId);
          out.push({
            resourceId,
            name: m.name || resourceId,
            slug: m.slug || resourceId,
            model: m.model,
          });
        }
        out.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

        search.loadedPages++;
        search.hasMore = cursor < modelPages.length;
        return out;
      },
    };

    return search;
  }

  async function related(resourceInstanceId: string): Promise<Relation[]> {
    const store = await getStore();
    const uri = `${rdfBaseUri}resource/${resourceInstanceId}`;

    const pageResult = store.pageForResource(uri);
    if (pageResult == null) return [];

    const pageInfo = typeof pageResult === 'string' ? JSON.parse(pageResult) : pageResult;
    const pageId: number = pageInfo.page_id;

    const dictId = store.lookupTerm(uri);
    if (dictId == null) return [];

    // Real resource-link page_o values are known page IDs; quantized literals
    // (dates, geo, booleans) can look like small integers.
    const pageMeta: PageMeta[] = JSON.parse(store.pageMetaJson());
    const validPages = new Set(pageMeta.map((pm) => pm.page_id));

    const quads: SummaryQuad[] = JSON.parse(store.summaryFromPage(pageId));

    // Reverse predicates (!) are always resource links by construction.
    const resourceQuads = quads.filter((q) => q.pred_uri.startsWith('!') || validPages.has(q.page_o));

    const relations: Relation[] = [];
    const seen = new Set<string>();

    for (const quad of resourceQuads) {
      const predUri = quad.pred_uri;
      const isReverse = predUri.startsWith('!');
      const alias = (isReverse ? predUri.slice(1) : predUri)
        .replace(`${rdfBaseUri}node/`, '')
        .replace(/_/g, ' ');

      const records: PageRecord[] = JSON.parse(await store.loadPredicateRecords(pageId, predUri));

      for (const rec of records) {
        if (rec.subject_id !== dictId) continue;
        if (!rec.object?.includes('/resource/')) continue;

        const key = `${predUri}|${rec.object}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const resourceId = rec.object.split('/resource/').pop()!;
        relations.push({
          predicate: alias,
          resourceId,
          slug: resourceId,
          name: resourceId,
          direction: isReverse ? 'incoming' : 'outgoing',
        });
      }
    }

    if (relations.length > 0) {
      await resolveRelationMeta(store, relations);
    }

    return relations;
  }

  // Names and slugs come from page metadata; older engines without it fall back to resource_names.json.
  async function resolveRelationMeta(store: any, relations: Relation[]): Promise<void> {
    const discovered: DiscoveredMeta[] = [];

    if (typeof store.loadResourceMeta === 'function') {
      const pageIds = new Set<number>();
      const uriMap = new Map<string, Relation[]>();

      for (const rel of relations) {
        const uri = `${rdfBaseUri}resource/${rel.resourceId}`;
        if (!uriMap.has(uri)) uriMap.set(uri, []);
        uriMap.get(uri)!.push(rel);

        const pidResult = store.pageForResource(uri);
        if (pidResult != null) {
          const pidInfo = typeof pidResult === 'string' ? JSON.parse(pidResult) : pidResult;
          pageIds.add(pidInfo.page_id);
        }
      }

      // loadResourceMeta takes &mut self in WASM: concurrent calls trigger aliasing errors.
      for (const pid of pageIds) {
        try {
          await store.loadResourceMeta(pid);
        } catch (e) {
          console.warn('[relations] loadResourceMeta failed for page', pid, e);
        }
      }

      for (const [uri, rels] of uriMap) {
        const infoStr = store.resourceInfo(uri);
        if (infoStr == null) continue;

        const info = JSON.parse(infoStr);
        for (const rel of rels) {
          rel.name = info.name || rel.resourceId;
          rel.slug = info.slug || rel.resourceId;
          rel.graphId = info.model || undefined;
          rel.modelName = info.model || undefined;
        }

        const resourceId = uri.split('/resource/').pop()!;
        discovered.push({
          id: resourceId,
          name: info.name || resourceId,
          slug: info.slug || resourceId,
          graphId: info.model || '',
        });
      }
    } else {
      try {
        const resp = await fetch(`${indexBaseUrl}resource_names.json`);
        if (resp.ok) {
          const names = (await resp.json()) as Record<string, string>;
          for (const rel of relations) {
            if (names[rel.resourceId]) {
              rel.name = names[rel.resourceId];
            }
          }
        }
      } catch (e) {
        console.warn('[relations] resource_names.json fallback failed', e);
      }
    }

    if (discovered.length > 0 && options.onMetaDiscovered) {
      options.onMetaDiscovered(discovered);
    }
  }

  return {
    related,
    modelResources,
    query: () => Promise.reject(new Error('query is not supported by the v1 engine')),
  };
}
