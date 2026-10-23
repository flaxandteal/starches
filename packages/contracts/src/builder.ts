import type { BuildManifest } from './generated/types.js';

/** An Arches JSON object (graph, collection or resource) as read from a source. */
export type ArchesJson = Record<string, unknown>;

/** An Arches resource plus the id of the graph it belongs to. */
export interface SourceRecord {
  graphId: string;
  resource: ArchesJson;
}

/** One search/map index row per resource: the unit that passes between the per-record and whole-build phases. */
export interface IndexEntry {
  loc: number[];
  hash: string;
  regcode: number;
  id: string | null;
  slug: string;
  category: string | null;
}

/** Values one indexer produces and a later one reads, by name. */
export interface SharedValues {
  [name: string]: unknown;
}

/** What every source, stage and indexer is given for one build. */
export interface BuildContext {
  outDir: string;
  workDir: string;
  includePrivate: boolean;
  minify: boolean;
  /** Records a non-fatal problem for the build summary. */
  warn(message: string): void;
  shared: SharedValues;
}

/** Produces Arches graphs, collections and resources. */
export interface Source {
  name: string;
  graphs(ctx: BuildContext): AsyncIterable<ArchesJson>;
  records(ctx: BuildContext): AsyncIterable<SourceRecord>;
}

/** Transforms one record, or returns null to drop it. */
export type Stage = (record: SourceRecord, ctx: BuildContext) => Promise<SourceRecord | null>;

/** What an indexer hands back: its manifest `outputs` entries, the files it wrote (role to path under `outDir`), and what its browser client needs. */
export interface IndexOutput {
  outputs?: Partial<BuildManifest['outputs']>;
  files?: Record<string, string>;
  client?: Record<string, unknown>;
}

/** Writes its own output from the index entries; the builder runs indexers after the ones in `requires`. */
export interface Indexer {
  name: string;
  formatVersion: number;
  /** JSON schema for this indexer's entry of `indexes`; the builder checks the entry against it before any indexer runs. */
  configSchema: object;
  /** Names of indexers that must run first. */
  requires: string[];
  build(entries: AsyncIterable<IndexEntry>, ctx: IndexContext): Promise<IndexOutput>;
}

/** What an indexer is given for one build: its own checked options and the build's records. */
export interface IndexContext extends BuildContext {
  /** This indexer's entry of `indexes` in prebuild.json, without `use`. */
  config: Record<string, unknown>;
  /** The preindexed records (`Asset[]` in the builder) and their registries. */
  preindex: { assetMetadata: unknown[]; registriesSet: Set<string> };
  permittedModels: string[];
  filterNames: string[];
}
