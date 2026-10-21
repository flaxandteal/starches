import type { RecordContext, RecordStage, RecordState } from '../types';
import { softDelete } from './soft-delete';
import { fileUrls, thumbnailUrl } from './file-urls';
import { descriptors } from './descriptors';
import { loadMeta, attachMeta } from './meta';
import { relatedCache } from './related-cache';
import { registries } from './registries';
import { versionSuffix } from './version-suffix';
import { writeRecord } from './write-record';

/** The per-record stages, in run order. The order is load-bearing: see each stage. */
export const recordStages: RecordStage[] = [
  softDelete,
  fileUrls,
  descriptors,
  loadMeta,
  thumbnailUrl,
  relatedCache,
  registries,
  attachMeta,
  versionSuffix,
  writeRecord,
];

/** Runs the stages in order; null if one drops the record. */
export async function runStages(stages: RecordStage[], state: RecordState, ctx: RecordContext): Promise<RecordState | null> {
  let current: RecordState | null = state;
  for (const stage of stages) {
    current = await stage(current, ctx);
    if (!current) return null;
  }
  return current;
}
