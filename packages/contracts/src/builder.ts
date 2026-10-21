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

/** Values one emitter produces and a later one reads, by name. */
export interface SharedValues {
  [name: string]: unknown;
}

/** What every source, stage and emitter is given for one build. */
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

/** Writes its own output from the index entries and returns the manifest `outputs` entries it wrote. */
export interface Emitter {
  name: string;
  formatVersion: number;
  emit(entries: AsyncIterable<IndexEntry>, ctx: BuildContext): Promise<Partial<BuildManifest['outputs']>>;
}
