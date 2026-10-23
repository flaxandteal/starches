import { describe, expectTypeOf, it } from 'vitest';
import type { BuildContext, IndexContext, Indexer, IndexEntry, IndexOutput, Source, SourceRecord, Stage } from '../src/builder.js';

describe('builder interfaces', () => {
  it('accepts a trivial source, stage and indexer', () => {
    const source: Source = {
      name: 's',
      async *graphs() {},
      async *records() {
        yield { graphId: 'g', resource: {} };
      },
    };
    const drop: Stage = async () => null;
    const keep: Stage = async (record) => record;
    const indexer: Indexer = {
      name: 'features',
      formatVersion: 1,
      configSchema: {},
      requires: [],
      async build() {
        return { outputs: { features: { path: 'global.fgb' } }, files: { features: 'global.fgb' }, client: {} };
      },
    };
    expectTypeOf(source.records).returns.toEqualTypeOf<AsyncIterable<SourceRecord>>();
    expectTypeOf(drop).returns.resolves.toEqualTypeOf<SourceRecord | null>();
    expectTypeOf(keep).parameter(1).toEqualTypeOf<BuildContext>();
    expectTypeOf(indexer.build).returns.resolves.toEqualTypeOf<IndexOutput>();
    expectTypeOf(indexer.build).parameter(0).toEqualTypeOf<AsyncIterable<IndexEntry>>();
    expectTypeOf(indexer.build).parameter(1).toEqualTypeOf<IndexContext>();
  });

  it('rejects an indexer returning an unknown outputs key', () => {
    const bad: Indexer = {
      name: 'bad',
      formatVersion: 1,
      configSchema: {},
      requires: [],
      // @ts-expect-error bogus is not a manifest outputs key
      async build() {
        return { outputs: { bogus: { path: 'x' } } };
      },
    };
    expectTypeOf(bad).toEqualTypeOf<Indexer>();
  });

  it('gives the context an explicit outDir and a warn collector', () => {
    expectTypeOf<BuildContext['outDir']>().toEqualTypeOf<string>();
    expectTypeOf<BuildContext['warn']>().parameters.toEqualTypeOf<[string]>();
  });

  it('gives an indexer its options, the records and the permitted models on top of the build context', () => {
    expectTypeOf<IndexContext>().toMatchTypeOf<BuildContext>();
    expectTypeOf<IndexContext['config']>().toEqualTypeOf<Record<string, unknown>>();
    expectTypeOf<IndexContext['preindex']['registriesSet']>().toEqualTypeOf<Set<string>>();
    expectTypeOf<IndexContext['permittedModels']>().toEqualTypeOf<string[]>();
  });
});
