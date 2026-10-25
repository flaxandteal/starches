import { describe, expect, it, vi } from 'vitest';
import { pagefindTextSearch, wrapFetchWithTextFallback } from '../src/pagefind.js';

const html = () => new Response('<html>blocked</html>', { status: 200, headers: { 'content-type': 'text/html' } });
const ok = (body: BodyInit, type = 'application/gzip') => new Response(body, { status: 200, headers: { 'content-type': type } });

describe('wrapFetchWithTextFallback', () => {
  const b64 = Buffer.from([1, 2, 3]).toString('base64');

  it('passes an ok response through', async () => {
    const res = ok('x');
    const original = vi.fn(async () => res);
    expect(await wrapFetchWithTextFallback(original)('/p/a.pf_meta')).toBe(res);
    expect(original).toHaveBeenCalledTimes(1);
  });

  it('retries a 404 as .txt and decodes it', async () => {
    const original = vi.fn(async (url: any) =>
      String(url).endsWith('.txt') ? ok(b64, 'text/plain') : new Response('', { status: 404 }));
    const res = await wrapFetchWithTextFallback(original as any)('/p/a.pf_fragment');
    expect(original).toHaveBeenLastCalledWith('/p/a.pf_fragment.txt', undefined);
    expect(res.headers.get('content-type')).toBe('application/octet-stream');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it('retries a text/html 200 as .txt', async () => {
    const original = vi.fn(async (url: any) => (String(url).endsWith('.txt') ? ok(b64, 'text/plain') : html()));
    const res = await wrapFetchWithTextFallback(original as any)('/p/a.pf_index');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it('types a recovered .pagefind as wasm', async () => {
    const original = vi.fn(async (url: any) => (String(url).endsWith('.txt') ? ok(b64, 'text/plain') : html()));
    const res = await wrapFetchWithTextFallback(original as any)('/p/pagefind_web_bg.pagefind');
    expect(res.headers.get('content-type')).toBe('application/wasm');
  });

  it('returns the original response when .txt is blocked too', async () => {
    const first = html();
    let n = 0;
    const original = vi.fn(async () => (n++ === 0 ? first : html()));
    expect(await wrapFetchWithTextFallback(original as any)('/p/a.pf_meta')).toBe(first);
    expect(original).toHaveBeenCalledTimes(2);
  });

  it('leaves other urls alone', async () => {
    const res = html();
    const original = vi.fn(async () => res);
    expect(await wrapFetchWithTextFallback(original)('/page.html')).toBe(res);
    expect(original).toHaveBeenCalledTimes(1);
  });

  it('wraps once', () => {
    const once = wrapFetchWithTextFallback(vi.fn() as any);
    expect(wrapFetchWithTextFallback(once)).toBe(once);
  });
});

describe('pagefindTextSearch', () => {
  it('passes the term and settings to the api and exposes getById', async () => {
    const found = { results: [{ id: 'h1' }] };
    const api = { search: vi.fn(async () => found) };
    const getById = vi.fn();
    const text = pagefindTextSearch(api as any, getById);
    const settings = { filters: { tags: ['r1'] } };
    expect(await text.search('chapel', settings as any)).toBe(found);
    expect(api.search).toHaveBeenCalledWith('chapel', settings);
    expect(text.getById).toBe(getById);
  });
});
