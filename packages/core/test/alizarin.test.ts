import { describe, expect, it, vi } from 'vitest';
import { createRecords, extractCentrePoint, geometryFromMetadata, withMetadataFallback } from '../src/alizarin.js';

const feature = (type: string, coordinates: unknown) => ({ features: [{ geometry: { type, coordinates } }] });

describe('extractCentrePoint', () => {
  it('returns a point as is', () => {
    expect(extractCentrePoint(feature('Point', [-5.9, 54.6]))).toEqual([-5.9, 54.6]);
  });

  it('averages a polygon ring', () => {
    expect(extractCentrePoint(feature('Polygon', [[[0, 0], [2, 0], [2, 2], [0, 2]]]))).toEqual([1, 1]);
  });

  it('accepts a ring without the outer wrapper', () => {
    expect(extractCentrePoint(feature('Polygon', [[0, 0], [2, 0], [2, 2], [0, 2]]))).toEqual([1, 1]);
  });

  it('flattens MultiPolygon nesting', () => {
    const multi = [[[[0, 0], [2, 0], [2, 2], [0, 2]]], [[[9, 9], [9, 8], [8, 8]]]];
    expect(extractCentrePoint(feature('MultiPolygon', multi))).toEqual([1, 1]);
  });

  it('gives null for bad input', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(extractCentrePoint(feature('Polygon', [[]]))).toBeNull();
    expect(extractCentrePoint(feature('Point', [NaN, 1]))).toBeNull();
    expect(extractCentrePoint(feature('Polygon', [[[500000, 300000], [500002, 300002]]]))).toBeNull();
    expect(extractCentrePoint({ features: [] })).toBeNull();
    expect(extractCentrePoint(undefined)).toBeNull();
    warn.mockRestore();
  });
});

const collection = feature('Point', [-5.9, 54.6]);
const raw = { geometry: JSON.stringify(collection), location: '[-5.9,54.6]' };
const expected = { geometry: collection, location: [-5.9, 54.6] };

describe('metadata fallback', () => {
  it('reads a plain object and a Map', () => {
    expect(geometryFromMetadata(raw)).toEqual(expected);
    expect(geometryFromMetadata(new Map(Object.entries(raw)))).toEqual(expected);
  });

  it('gives null for bad JSON, a bad location, or no metadata', () => {
    const none = { geometry: null, location: null };
    expect(geometryFromMetadata({ geometry: '{nope', location: 'x' })).toEqual(none);
    expect(geometryFromMetadata({ location: '[1,2,3]' }).location).toBeNull();
    expect(geometryFromMetadata(undefined)).toEqual(none);
  });

  it('uses the metadata only without location_data', () => {
    expect(withMetadataFallback(false, { geometry: null, location: null }, raw)).toEqual(expected);
    const polygon = { geometry: { type: 'polygon' }, location: [1, 2] as [number, number] };
    expect(withMetadataFallback(true, polygon, raw)).toBe(polygon);
  });
});

const coords = (geometry: unknown) => ({ geospatial_coordinates: { forJson: async () => geometry } });
const point = feature('Point', [1, 2]);
const polygon = feature('Polygon', [[[0, 0], [4, 0], [4, 4], [0, 4]]]);

function fakeRecord(geometryData: unknown, hasLocation = true) {
  return {
    id: 'abc',
    __has: async () => hasLocation,
    location_data: hasLocation ? { geometry: geometryData } : undefined,
    $: { getName: async () => 'A name' },
  };
}

function fakeAlizarin(record: any = fakeRecord([])) {
  const calls = { initialize: 0, clients: [] as any[] };
  class Client {
    constructor(public root: string, public paths: unknown) {
      calls.clients.push(this);
    }
    async getResource() {
      return { resourceinstance: { resourceinstanceid: 'abc' }, metadata: raw };
    }
  }
  const finds: string[] = [];
  const graphManager: any = {
    initialize: async () => { calls.initialize++; },
    getResource: async (slug: string) => (await calls.clients[0].getResource(), record),
    get: async (model: string) => ({ find: async (slug: string) => (finds.push(`${model}:${slug}`), record) }),
  };
  const alizarin: any = {
    client: { ArchesClientRemoteStatic: Client },
    graphManager,
    staticStore: {},
    RDM: {},
    viewModels: { CUSTOM_DATATYPES: new Map<string, string>() },
    wasmReady: Promise.resolve(),
  };
  return { alizarin, calls, finds };
}

describe('createRecords', () => {
  it('builds the client from the given paths and assigns it to all three stores', async () => {
    const { alizarin, calls } = fakeAlizarin();
    const paths = { graphs: 'x' };
    await createRecords(alizarin, { paths }).init();
    expect(calls.clients[0].paths).toBe(paths);
    expect(alizarin.graphManager.archesClient).toBe(calls.clients[0]);
    expect(alizarin.staticStore.archesClient).toBe(calls.clients[0]);
    expect(alizarin.RDM.archesClient).toBe(calls.clients[0]);
  });

  it('initialises once however often init is called', async () => {
    const { alizarin, calls } = fakeAlizarin();
    const records = createRecords(alizarin, { paths: {} });
    await Promise.all([records.init(), records.init()]);
    await records.init();
    expect(calls.initialize).toBe(1);
    expect(calls.clients).toHaveLength(1);
  });

  it('sets zero, one or two custom datatypes', async () => {
    for (const customDatatypes of [undefined, { a: 'x' }, { a: 'x', b: 'y' }]) {
      const { alizarin } = fakeAlizarin();
      await createRecords(alizarin, { paths: {}, customDatatypes }).init();
      expect(Object.fromEntries(alizarin.viewModels.CUSTOM_DATATYPES)).toEqual(customDatatypes ?? {});
    }
  });

  it('loads by slug, or through a model when one is given', async () => {
    const { alizarin, finds } = fakeAlizarin(fakeRecord([coords(point)]));
    const records = createRecords(alizarin, { paths: {} });
    await records.init();
    const plain = await records.load('s1');
    expect(plain.meta.title).toBe('A name');
    expect(plain.meta.resourceinstanceid).toBe('abc');
    await records.load('s2', 'Vessel');
    expect(finds).toEqual(['Vessel:s2']);
  });

  it('reads metadata from zero, one and two geometries', async () => {
    const load = async (geometryData: unknown) => {
      const { alizarin } = fakeAlizarin(fakeRecord(geometryData));
      const records = createRecords(alizarin, { paths: {} });
      await records.init();
      return (await records.load('s')).meta;
    };
    expect(await load([])).toMatchObject({ geometry: null, location: null });
    expect(await load([coords(point)])).toMatchObject({ geometry: point, location: [1, 2] });
    expect(await load([coords(point), coords(polygon)])).toMatchObject({ geometry: polygon, location: [1, 2] });
  });

  it('falls back to the builder metadata without location_data', async () => {
    const { alizarin } = fakeAlizarin(fakeRecord(undefined, false));
    const records = createRecords(alizarin, { paths: {} });
    await records.init();
    expect((await records.load('s')).meta).toMatchObject(expected);
  });

  it('prefers location_data over the metadata', async () => {
    const { alizarin } = fakeAlizarin(fakeRecord([coords(polygon)]));
    const records = createRecords(alizarin, { paths: {} });
    await records.init();
    expect((await records.load('s')).meta.geometry).toBe(polygon);
  });
});
