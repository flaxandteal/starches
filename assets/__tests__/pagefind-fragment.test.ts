import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';

vi.mock('../manifest', () => ({ loadManifest: async () => null, outputUrl: (_m: unknown, _k: string, fallback: string) => fallback }));

const record = {
  url: '/asset/?slug=a_1',
  content: 'A chapel by the quay',
  meta: { title: 'A chapel', slug: 'a_1', resourceinstanceid: 'id-1' },
  filters: { tags: ['register-1'] },
};
const plain = Buffer.from('pagefind_dcd' + JSON.stringify(record));

let fragment: typeof import('../pagefind-fragment');
let fetchMock: ReturnType<typeof vi.fn>;

const respond = (bytes: Buffer) =>
  vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer }));

beforeEach(async () => {
  vi.resetModules();
  fragment = await import('../pagefind-fragment');
});

describe('loadFragment', () => {
  it('decodes a gzipped fragment with the pagefind_dcd header', async () => {
    fetchMock = respond(gzipSync(plain));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fragment.loadFragment('en_abc')).toEqual(record);
    expect(fetchMock).toHaveBeenCalledWith('/pagefind/fragment/en_abc.pf_fragment');
  });

  it('accepts an already-decompressed fragment', async () => {
    vi.stubGlobal('fetch', respond(plain));
    expect(await fragment.loadFragment('en_abc')).toEqual(record);
  });

  it('fetches each hash once', async () => {
    fetchMock = respond(gzipSync(plain));
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([fragment.loadFragment('en_a'), fragment.loadFragment('en_a')]);
    await fragment.loadFragment('en_a');
    await fragment.loadFragment('en_b');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
