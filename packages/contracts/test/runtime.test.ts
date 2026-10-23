import { describe, expect, expectTypeOf, it } from 'vitest';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { brand } from '../src/brand.js';
import {
  CONTRACTS_VERSION,
  EVENT_NAMES,
  eventName,
  type Features,
  type PagefindHash,
  type Records,
  type Relations,
  type ResourceId,
  type SpatialIndex,
  type CoreApi,
  type Sync,
  type TextSearch,
} from '../src/runtime.js';

describe('runtime', () => {
  it('prefixes event names from the brand', () => {
    expect(eventName('results')).toBe(`${brand.eventPrefix}results`);
    expect(eventName('error')).toBe(`${brand.eventPrefix}error`);
  });

  it('lists the five events', () => {
    expect([...EVENT_NAMES]).toEqual(['results', 'select', 'bounds', 'context', 'error']);
  });

  it('exports the version', () => {
    expect(CONTRACTS_VERSION).toBe(1);
  });

  it('bundles without reaching a generated file', () => {
    const result = buildSync({
      entryPoints: [fileURLToPath(new URL('../src/runtime.ts', import.meta.url))],
      bundle: true,
      write: false,
      metafile: true,
      format: 'esm',
    });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.some((p) => p.endsWith('runtime.ts'))).toBe(true);
    expect(inputs.some((p) => p.includes('generated/'))).toBe(false);
  });

  it('is implementable by plain objects', () => {
    const hash = 'h' as PagefindHash;
    const id = 'i' as ResourceId;
    const textSearch: TextSearch = { search: async () => [hash], getById: async () => null };
    const spatial: SpatialIndex = { idsInBounds: async () => [hash], nearest: async () => hash, pointOf: () => [0, 0] };
    const features: Features = { inBounds: async () => [], forIds: async () => [] };
    const records: Records = { load: async () => ({}) };
    const relations: Relations = { related: async () => [id], query: async () => [id] };
    const sync: Sync = { pull: async () => {}, push: async () => {}, observations: async () => [] };
    const core: CoreApi = { provide() {}, has: () => false, get: async () => undefined as never, on: () => () => {}, emit() {} };
    expectTypeOf(textSearch.search).returns.resolves.toEqualTypeOf<PagefindHash[]>();
    expectTypeOf(spatial.pointOf).returns.toEqualTypeOf<[number, number] | undefined>();
    expectTypeOf(relations.related).returns.resolves.toEqualTypeOf<ResourceId[]>();
    expect([features, records, sync, core]).toHaveLength(4);
  });
});
