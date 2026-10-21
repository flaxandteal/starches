import * as fs from 'fs';
import { safeJoinPath } from '../safe-utils';
import type { RecordStage } from '../types';

/** Writes `business_data/<slug>.json`. */
export const writeRecord: RecordStage = async (state, ctx) => {
  const businessDataDir = `${ctx.siteDir}/definitions/business_data`;
  await fs.promises.mkdir(businessDataDir, { recursive: true });
  await fs.promises.writeFile(safeJoinPath(businessDataDir, `${state.meta!.slug}.json`), state.serial!);
  return state;
};
