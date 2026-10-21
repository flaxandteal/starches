import type { BuildContext, BuildManifest, Emitter, IndexEntry } from "@starches/contracts";

/** Runs the emitters in order and merges the manifest `outputs` entries they return. */
export async function runEmitters(
  entries: AsyncIterable<IndexEntry>,
  emitters: Emitter[],
  ctx: BuildContext,
): Promise<Partial<BuildManifest["outputs"]>> {
  const outputs: Partial<BuildManifest["outputs"]> = {};
  for (const emitter of emitters) {
    Object.assign(outputs, await emitter.emit(entries, ctx));
  }
  return outputs;
}
