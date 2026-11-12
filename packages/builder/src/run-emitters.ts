import { INDEXES_FILE } from "@starches/contracts/node";
import type { BuildManifest, IndexContext, IndexEntry, IndexOutput, Indexer } from "@starches/contracts";
import { Ajv } from "ajv";
import fs from "fs";
import path from "path";

import type { PlannedIndexer } from "./emitters";
import { schemaErrorMessages } from "./search-definition";

/** Every indexer option in the site config that its indexer's configSchema rejects. */
function configErrors(planned: PlannedIndexer[], siteDir: string): string[] {
  const ajv = new Ajv({ allErrors: true });
  const errors: string[] = [];
  for (const { key, indexer, config } of planned) {
    const validate = ajv.compile(indexer.configSchema);
    if (!validate(config)) errors.push(...schemaErrorMessages(validate.errors, siteDir, key));
  }
  return errors;
}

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

/** Checks every indexer's options, then runs the indexers after the ones they require, writes indexes.json, and returns the merged manifest `outputs` entries. */
export async function runEmitters(
  entries: AsyncIterable<IndexEntry>,
  planned: PlannedIndexer[],
  ctx: Omit<IndexContext, "config">,
): Promise<Partial<BuildManifest["outputs"]>> {
  const errors = configErrors(planned, ctx.workDir);
  if (errors.length > 0) throw new Error(errors.join("\n"));
  const configs = new Map(planned.map(({ indexer, config }) => [indexer, config]));
  const outputs: Partial<BuildManifest["outputs"]> = {};
  const indexes: Record<string, Required<Pick<IndexOutput, "files" | "client">>> = {};
  for (const indexer of inDependencyOrder(planned.map(({ indexer }) => indexer))) {
    const result = await indexer.build(entries, { ...ctx, config: configs.get(indexer)! });
    Object.assign(outputs, result.outputs);
    indexes[indexer.name] = { files: result.files ?? {}, client: result.client ?? {} };
  }
  await fs.promises.mkdir(ctx.outDir, { recursive: true });
  await fs.promises.writeFile(path.join(ctx.outDir, INDEXES_FILE), JSON.stringify(indexes, null, 2));
  return outputs;
}
