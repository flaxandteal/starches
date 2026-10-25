import crypto from "crypto";
import fs from "fs";
import path from "path";
import { brand, type BuildManifest } from "@starches/contracts";

import { REGISTRIES } from "./utils";
import type { CardField } from "./search-definition";
import pkg from "../package.json" with { type: "json" };

type ManifestGraphs = {[graphId: string]: {template?: string, slugPrefixes?: string[]}};

interface ManifestInput {
  /** name is a translatable string; String() is what names the graph's file. */
  models: {[graphId: string]: {name?: unknown}}
  labels: Record<string, string>
  graphs?: ManifestGraphs
  /** The `outputs` entries the emitters returned. */
  emitted: Partial<BuildManifest["outputs"]>
  /** Graph ids that have a compiled page plan. */
  pagePlans?: string[]
  /** Card schema per graph id, for graphs whose prebuild.json entry has a `card`. */
  cards?: {[graphId: string]: CardField[]}
}

/** Describes the output layout: the emitters' entries plus the fixed ones, listing only outputs this run wrote. */
export function buildManifest({ models, labels, graphs, emitted, pagePlans = [], cards = {} }: ManifestInput): BuildManifest {
  if (!emitted.text) {
    throw new Error("no emitter produced the text index, so the manifest has no `text` output");
  }
  const outputs: BuildManifest["outputs"] = {
    text: emitted.text,
    records: { path: "definitions/business_data/{slug}.json" },
    recordIndex: { path: "definitions/business_data/_{graphid}.json" },
    graphs: { path: "definitions/graphs/resource_models/{name}.json", index: "definitions/graphs/_all.json" },
    reference: { path: "definitions/reference_data/collections/{id}.json" },
  };
  if (Object.keys(labels).length > 0) {
    outputs.filterLabels = { path: "pagefind/filter-labels.json" };
  }
  if (emitted.spatial) outputs.spatial = emitted.spatial;
  if (emitted.features) outputs.features = emitted.features;
  if (emitted.registerFeatures) outputs.registerFeatures = emitted.registerFeatures;
  if (emitted.cards) outputs.cards = emitted.cards;

  if (pagePlans.length > 0) {
    outputs.pagePlans = { path: "page-plans/{graphid}.json", formatVersion: 1 };
  }

  const manifestModels: NonNullable<BuildManifest["models"]> = {};
  for (const [graphId, meta] of Object.entries(models)) {
    const { template, slugPrefixes } = graphs?.[graphId] ?? {};
    manifestModels[graphId] = { name: String(meta.name) };
    if (template) manifestModels[graphId].template = template;
    if (slugPrefixes) manifestModels[graphId].slugPrefixes = slugPrefixes;
    if (pagePlans.includes(graphId)) manifestModels[graphId].pagePlan = true;
    if (cards[graphId]) manifestModels[graphId].card = cards[graphId];
  }

  return {
    formatVersion: 1,
    buildId: `${new Date().toISOString()}-${crypto.randomBytes(3).toString("hex")}`,
    builder: `${pkg.name}@${pkg.version}`,
    outputs,
    models: manifestModels,
    registers: REGISTRIES.map((slug) => (labels[slug] ? { slug, label: labels[slug] } : { slug })),
  };
}

export async function writeManifest(outputDir: string, manifest: BuildManifest): Promise<void> {
  await fs.promises.writeFile(path.join(outputDir, brand.manifestFile), JSON.stringify(manifest, null, 2));
}
