import type { SearchResult, SearchSettings } from './search.js';

const PAGEFIND_BINARY_RE = /\.(pf_meta|pf_fragment|pf_index|pf_filter|pagefind)$/;
const WRAPPED = Symbol.for('text-fallback-fetch');
const HEADER = 'pagefind_dcd';

type Fetch = typeof fetch;

const blocked = (response: Response) =>
  !response.ok || (response.headers.get('content-type') || '').includes('text/html');

/** Retries a blocked or missing Pagefind file as its base64 `.txt` sidecar; returns `fetch` itself if already wrapped. */
export function wrapFetchWithTextFallback(original: Fetch): Fetch {
  if ((original as any)[WRAPPED]) return original;
  const wrapped = async (input: Parameters<Fetch>[0], init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const response = await original(input, init);
    if (!PAGEFIND_BINARY_RE.test(url) || !blocked(response)) return response;

    console.warn(`[pagefind-proxy] ${url} returned ${response.status} (likely proxy block or missing), trying .txt fallback`);
    try {
      const txtResponse = await original(url + '.txt', init);
      if (blocked(txtResponse)) {
        console.error(`[pagefind-proxy] .txt fallback for ${url} also failed`);
        return response;
      }
      const b64 = (await txtResponse.text()).trim();
      const binary = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      // Pagefind only streams-compiles the wasm if it is served as exactly application/wasm.
      const type = url.endsWith('.pagefind') ? 'application/wasm' : 'application/octet-stream';
      return new Response(binary.buffer, { status: 200, statusText: 'OK', headers: { 'Content-Type': type } });
    } catch (e) {
      console.error(`[pagefind-proxy] .txt fallback failed for ${url}:`, e);
      return response;
    }
  };
  (wrapped as any)[WRAPPED] = true;
  return wrapped as Fetch;
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Parsed JSON of a Pagefind fragment's bytes, gzipped or already decompressed. */
export async function decodeFragment(bytes: Uint8Array): Promise<any> {
  const isPlain = new TextDecoder().decode(bytes.subarray(0, HEADER.length)) === HEADER;
  const plain = isPlain ? bytes : await gunzip(bytes);
  return JSON.parse(new TextDecoder().decode(plain.subarray(HEADER.length)));
}

/** Returns `getById(hash)`: card data fetched once per hash per page; hashes are build-scoped, so nothing is persisted. */
export function createFragmentLoader(options: { baseUrl: () => Promise<string>; fetch?: Fetch }) {
  const fragments = new Map<string, Promise<any>>();
  async function fetchFragment(hash: string): Promise<any> {
    const base = (await options.baseUrl()).replace(/\/$/, '');
    const response = await (options.fetch ?? fetch)(`${base}/fragment/${hash}.pf_fragment`);
    if (!response.ok) throw new Error(`Fragment ${hash} returned ${response.status}`);
    return decodeFragment(new Uint8Array(await response.arrayBuffer()));
  }
  return (hash: string): Promise<any> => {
    let fragment = fragments.get(hash);
    if (!fragment) {
      fragment = fetchFragment(hash);
      fragments.set(hash, fragment);
    }
    return fragment;
  };
}

export interface PagefindApi {
  search(term: string, settings?: SearchSettings): Promise<{ results: SearchResult[] }>;
}

/** The Pagefind implementation of text search: `search` is Pagefind's own, `getById` loads a card by hash. */
export function pagefindTextSearch(api: PagefindApi, getById: (hash: string) => Promise<any>) {
  return {
    search: (term: string, settings?: SearchSettings) => api.search(term, settings),
    getById,
  };
}
