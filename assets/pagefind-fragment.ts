import { loadManifest, outputUrl } from './manifest';

const HEADER = 'pagefind_dcd';

const fragments = new Map<string, Promise<any>>();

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

/** Card data for a Pagefind hash, fetched once per page; hashes are build-scoped, so nothing is persisted. */
export function loadFragment(hash: string): Promise<any> {
  let fragment = fragments.get(hash);
  if (!fragment) {
    fragment = fetchFragment(hash);
    fragments.set(hash, fragment);
  }
  return fragment;
}

async function fetchFragment(hash: string): Promise<any> {
  const base = outputUrl(await loadManifest(), 'text', '/pagefind').replace(/\/$/, '');
  const response = await fetch(`${base}/fragment/${hash}.pf_fragment`);
  if (!response.ok) throw new Error(`Fragment ${hash} returned ${response.status}`);
  return decodeFragment(new Uint8Array(await response.arrayBuffer()));
}
