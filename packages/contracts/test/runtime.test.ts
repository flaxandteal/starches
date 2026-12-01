import { describe, expect, expectTypeOf, it } from 'vitest';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { brand } from '../src/brand.js';
import {
  EVENT_NAMES,
  eventName,
  type Relations,
  type ResourceId,
  type CoreApi,
  type Sync,
} from '../src/runtime.js';

describe('runtime', () => {
  it('prefixes event names from the brand', () => {
    expect(eventName('results')).toBe(`${brand.eventPrefix}results`);
    expect(eventName('error')).toBe(`${brand.eventPrefix}error`);
  });

  it('lists the five events', () => {
    expect([...EVENT_NAMES]).toEqual(['results', 'select', 'bounds', 'context', 'error']);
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
    const id = 'i' as ResourceId;
    const relations: Relations = { related: async () => [id], query: async () => [id] };
    const sync: Sync = { pull: async () => {}, push: async () => {}, observations: async () => [] };
    const core: CoreApi = { provide() {}, has: () => false, get: async () => undefined as never, on: () => () => {}, emit() {} };
    expectTypeOf(relations.related).returns.resolves.toEqualTypeOf<ResourceId[]>();
    expect([sync, core]).toHaveLength(2);
  });
});
