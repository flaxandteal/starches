import { INDEXES_FILE } from "@starches/contracts/node";
import type { BuildContext, BuildManifest, IndexEntry, IndexOutput, Indexer } from "@starches/contracts";
import fs from "fs";
import path from "path";

/** The indexers with each one after those it requires; ties keep the given order. */
function inDependencyOrder(indexers: Indexer[]): Indexer[] {
  const byName = new Map(indexers.map((indexer) => [indexer.name, indexer]));
  const ordered: Indexer[] = [];
  const visiting = new Set<string>();
  function visit(indexer: Indexer) {
    if (ordered.includes(indexer)) return;
    if (visiting.has(indexer.name)) throw new Error(`indexer ${indexer.name} requires itself through a cycle`);
    visiting.add(indexer.name);
    for (const required of indexer.requires) {
      const dependency = byName.get(required);
      if (!dependency) throw new Error(`indexer ${indexer.name} requires ${required}, which is not being run`);
      visit(dependency);
    }
    ordered.push(indexer);
  }
  indexers.forEach((indexer) => visit(indexer));
  return ordered;
}

/** Runs the indexers after the ones they require, writes indexes.json, and returns the merged manifest `outputs` entries. */
export async function runEmitters(
  entries: AsyncIterable<IndexEntry>,
  indexers: Indexer[],
  ctx: BuildContext,
): Promise<Partial<BuildManifest["outputs"]>> {
  const outputs: Partial<BuildManifest["outputs"]> = {};
  const indexes: Record<string, Required<Pick<IndexOutput, "files" | "client">>> = {};
  for (const indexer of inDependencyOrder(indexers)) {
    const result = await indexer.build(entries, ctx);
    Object.assign(outputs, result.outputs);
    indexes[indexer.name] = { files: result.files ?? {}, client: result.client ?? {} };
  }
  await fs.promises.mkdir(ctx.outDir, { recursive: true });
  await fs.promises.writeFile(path.join(ctx.outDir, INDEXES_FILE), JSON.stringify(indexes, null, 2));
  return outputs;
}
