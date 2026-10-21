import { describe, expectTypeOf, it } from 'vitest';
import type { BuildContext, Emitter, IndexEntry, Source, SourceRecord, Stage } from '../src/builder.js';
import type { BuildManifest } from '../src/generated/types.js';

describe('builder interfaces', () => {
  it('accepts a trivial source, stage and emitter', () => {
    const source: Source = {
      name: 's',
      async *graphs() {},
      async *records() {
        yield { graphId: 'g', resource: {} };
      },
    };
    const drop: Stage = async () => null;
    const keep: Stage = async (record) => record;
    const emitter: Emitter = {
      name: 'ids',
      formatVersion: 1,
      async emit() {
        return { ids: { path: 'ids.json' } };
      },
    };
    expectTypeOf(source.records).returns.toEqualTypeOf<AsyncIterable<SourceRecord>>();
    expectTypeOf(drop).returns.resolves.toEqualTypeOf<SourceRecord | null>();
    expectTypeOf(keep).parameter(1).toEqualTypeOf<BuildContext>();
    expectTypeOf(emitter.emit).returns.resolves.toEqualTypeOf<Partial<BuildManifest['outputs']>>();
    expectTypeOf(emitter.emit).parameter(0).toEqualTypeOf<AsyncIterable<IndexEntry>>();
  });

  it('rejects an emitter returning an unknown outputs key', () => {
    const bad: Emitter = {
      name: 'bad',
      formatVersion: 1,
      // @ts-expect-error bogus is not a manifest outputs key
      async emit() {
        return { bogus: { path: 'x' } };
      },
    };
    expectTypeOf(bad).toEqualTypeOf<Emitter>();
  });

  it('gives the context an explicit outDir and a warn collector', () => {
    expectTypeOf<BuildContext['outDir']>().toEqualTypeOf<string>();
    expectTypeOf<BuildContext['warn']>().parameters.toEqualTypeOf<[string]>();
  });
});
