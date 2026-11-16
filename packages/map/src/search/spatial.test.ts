import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Flatbush from 'flatbush';
import { serialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { createSpatial, loadSpatial } from './spatial.js';
import type { SpatialRow } from './spatial.js';

const coords: [number, number][] = [[1, 2], [3, 4], [5, 6], [1.01, 2.01], [9, 9]];
const hashes = ['a', 'b', 'c', 'd', 'e'];
const regcodes = [7, 7, 8, 8, 7];
const rows: SpatialRow[] = hashes.map((h, i) => [h, regcodes[i], i === 1 ? null : 'Church']);

function buildIndex() {
  const index = new Flatbush(coords.length);
  for (const [x, y] of coords) index.add(x, y, x, y);
  index.finish();
  return index;
}

const features = coords.map(([x, y], i) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [x, y] },
  properties: { hash: hashes[i], regcode: regcodes[i] },
}));

/** The JS writer cannot write the packed R-tree a bbox read needs, so splice a one-level tree in after the header. */
function indexedFgb() {
  const whole = serialize({ type: 'FeatureCollection', features } as never);
  const headerEnd = (bytes: Uint8Array) => 12 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true);
  const view = new DataView(whole.buffer, whole.byteOffset);
  // Header.index_node_size is vtable slot 9; the writer leaves it 0, a tree of node size 16 needs 16.
  const table = 12 + view.getUint32(12, true);
  const vtable = table - view.getInt32(table, true);
  view.setUint16(table + view.getUint16(vtable + 4 + 2 * 9, true), 16, true);

  const featureBytes = features.map((f) => {
    const one = serialize({ type: 'FeatureCollection', features: [f] } as never);
    return one.slice(headerEnd(one));
  });
  const tree = new DataView(new ArrayBuffer(40 * (coords.length + 1)));
  const node = (n: number, box: number[], offset: number) => {
    box.forEach((v, k) => tree.setFloat64(40 * n + 8 * k, v, true));
    tree.setBigUint64(40 * n + 32, BigInt(offset), true);
  };
  node(0, [1, 2, 9, 9], 1);
  let offset = 0;
  coords.forEach(([x, y], i) => {
    node(i + 1, [x, y, x, y], offset);
    offset += featureBytes[i].length;
  });
  const header = whole.slice(0, headerEnd(whole));
  const out = new Uint8Array(header.length + tree.byteLength + offset);
  out.set(header);
  out.set(new Uint8Array(tree.buffer), header.length);
  out.set(new Uint8Array(featureBytes.flatMap((b) => [...b])), header.length + tree.byteLength);
  return out;
}

const fgb = indexedFgb();

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url !== '/features.fgb') {
      res.writeHead(404).end();
      return;
    }
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    if (!range) {
      res.writeHead(200, { 'Content-Length': fgb.length }).end(Buffer.from(fgb));
      return;
    }
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), fgb.length - 1) : fgb.length - 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fgb.length}`,
      'Content-Length': end - start + 1,
    }).end(Buffer.from(fgb.slice(start, end + 1)));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe('idsInBounds', () => {
  it('returns the hashes of the points in the box', () => {
    const spatial = createSpatial(buildIndex(), rows, '');
    expect(spatial.idsInBounds([0, 0, 3.5, 4.5])).toEqual(new Set(['a', 'b', 'd']));
    expect(spatial.idsInBounds([20, 20, 21, 21])).toEqual(new Set());
  });
});

describe('pointOf', () => {
  it('reads point and category from three-column rows', () => {
    const spatial = createSpatial(buildIndex(), rows, '');
    expect(spatial.pointOf('a')).toEqual({ point: [1, 2], category: 'Church' });
    expect(spatial.pointOf('b')).toEqual({ point: [3, 4], category: null });
    expect(spatial.pointOf('nope')).toBeUndefined();
  });

  it('returns nothing for two-column (old) rows', () => {
    const old = rows.map(([h, r]) => [h, r] as SpatialRow);
    expect(createSpatial(buildIndex(), old, '').pointOf('a')).toBeUndefined();
  });
});

describe('record-keyed rows', () => {
  const recordRows: SpatialRow[] = rows.map(([, regcode, category], i) => [`0000000${i}-aaaa-bbbb-cccc-000000000000`, regcode, category]);

  it('look up points and bounds by record id', () => {
    const spatial = createSpatial(buildIndex(), recordRows, '');
    expect(spatial.pointOf(recordRows[0][0])).toEqual({ point: [1, 2], category: 'Church' });
    expect(spatial.pointOf('a')).toBeUndefined();
    expect(spatial.idsInBounds([0, 0, 3.5, 4.5])).toEqual(new Set([recordRows[0][0], recordRows[1][0], recordRows[3][0]]));
  });
});

describe('FlatGeobuf reads', () => {
  it('inBounds returns the records with their hash and reports the header', async () => {
    const spatial = createSpatial(buildIndex(), rows, `${base}/features.fgb`);
    let count: number | undefined;
    const records = await spatial.inBounds([0, 0, 10, 10], (h) => { count = h.featuresCount; });
    expect(records.map((r) => r.hash).sort()).toEqual(hashes);
    expect(records[0].properties.regcode).toBeTypeOf('number');
    expect(count).toBe(5);
  });

  it('nearest picks the closest feature, optionally within a regcode', async () => {
    const spatial = createSpatial(buildIndex(), rows, `${base}/features.fgb`);
    const any = await spatial.nearest([1.002, 2.002]);
    expect(any.properties.hash).toBe('a');
    const sameRegcode = await spatial.nearest([1.002, 2.002], 8);
    expect(sameRegcode.properties.hash).toBe('d');
    expect(await spatial.nearest([50, 50])).toBeUndefined();
  });
});

describe('features read once', () => {
  function countingFetch() {
    const calls: string[] = [];
    const fetchFeatures = (async (url: string) => {
      calls.push(url);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return new Response(fgb);
    }) as unknown as typeof fetch;
    return { calls, fetchFeatures };
  }

  it('answers 20 more viewport queries without fetching again', async () => {
    const { calls, fetchFeatures } = countingFetch();
    const spatial = createSpatial(buildIndex(), rows, 'f.fgb', fetchFeatures);
    expect((await spatial.inBounds([0, 0, 10, 10])).length).toBe(5);
    for (let i = 0; i < 20; i++) {
      const records = await spatial.inBounds([0, 0, 3.5 + i, 4.5 + i]);
      expect(records.length).toBeGreaterThanOrEqual(3);
    }
    expect(await spatial.inBounds([0, 0, 3.5, 4.5]).then((r) => r.map((re) => re.hash))).toEqual(['a', 'b', 'd']);
    expect(await spatial.nearest([1.002, 2.002]).then((f) => f.properties.hash)).toBe('a');
    expect(calls).toEqual(['f.fgb']);
  });

  it('shares one fetch between concurrent first calls', async () => {
    const { calls, fetchFeatures } = countingFetch();
    const spatial = createSpatial(buildIndex(), rows, 'f.fgb', fetchFeatures);
    const counts: number[] = [];
    const [first, second, near] = await Promise.all([
      spatial.inBounds([0, 0, 10, 10], (h) => counts.push(h.featuresCount)),
      spatial.inBounds([0, 0, 3.5, 4.5], (h) => counts.push(h.featuresCount)),
      spatial.nearest([5, 6]),
    ]);
    expect(first.length).toBe(5);
    expect(second.length).toBe(3);
    expect(near.properties.hash).toBe('c');
    expect(counts).toEqual([5, 5]);
    expect(calls).toEqual(['f.fgb']);
  });

  it('finds a polygon by its bounding box', async () => {
    const polygon = serialize({ type: 'FeatureCollection', features: [{
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[[10, 10], [12, 10], [12, 12], [10, 12], [10, 10]]] },
      properties: { hash: 'p', regcode: 7 },
    }] } as never);
    const spatial = createSpatial(null, [], 'f.fgb', (async () => new Response(polygon as Uint8Array<ArrayBuffer>)) as unknown as typeof fetch);
    expect((await spatial.inBounds([11.5, 11.5, 13, 13])).map((r) => r.hash)).toEqual(['p']);
    expect(await spatial.inBounds([12.5, 12.5, 13, 13])).toEqual([]);
  });

  it('tries again after a failed read', async () => {
    const responses = [new Response('', { status: 503 }), new Response(fgb)];
    const spatial = createSpatial(buildIndex(), rows, 'f.fgb', (async () => responses.shift()) as unknown as typeof fetch);
    expect(await spatial.inBounds([0, 0, 10, 10])).toEqual([]);
    expect((await spatial.inBounds([0, 0, 10, 10])).length).toBe(5);
  });
});

describe('loadSpatial', () => {
  it('returns null when a file is missing', async () => {
    const spatial = await loadSpatial({
      indexUrl: `${base}/missing.bin`,
      rowsUrl: `${base}/missing.json`,
      featuresUrl: `${base}/features.fgb`,
      fetch,
    });
    expect(spatial).toBeNull();
  });

  it('loads an index and rows', async () => {
    const bytes = buildIndex().data;
    const responses = [new Response(bytes as ArrayBuffer), new Response(JSON.stringify(rows))];
    const spatial = await loadSpatial({
      indexUrl: 'i',
      rowsUrl: 'r',
      featuresUrl: 'f',
      fetch: (async () => responses.shift()) as unknown as typeof fetch,
    });
    expect(spatial?.idsInBounds([0, 0, 2, 3])).toEqual(new Set(['a', 'd']));
  });
});
