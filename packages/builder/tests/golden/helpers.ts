import { jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
// The fixtures package shares the builder's npm scope, so a rename needs no change here.
const scope = require("../../package.json").name.split("/")[0];
const FIXTURE_PREBUILD = path.join(path.dirname(require.resolve(`${scope}/fixtures/package.json`)), "data/prebuild");
const REGISTRY_GRAPH_ID = "00000000-0000-4000-8000-000000000001";

function readJson(file: string): any {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file: string, value: unknown) {
  fs.writeFileSync(file, JSON.stringify(value));
}

/**
 * Copies the fixtures into a temp working directory, adjusted for what the builder needs and the
 * fixtures do not yet provide:
 * - graphs.json names without ".json", as real sites have them (the builder appends it);
 * - a Registry model, which the builder always loads (a renamed copy of Person here);
 * - `__scopes: ["public"]` on resources of public sources, which is how the builder decides what
 *   is public.
 */
export function seedWorkDir(): string {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "golden-"));
  const prebuild = path.join(workDir, "prebuild");
  fs.cpSync(FIXTURE_PREBUILD, prebuild, { recursive: true });

  const graphsFile = path.join(prebuild, "graphs.json");
  const graphs = readJson(graphsFile);
  for (const model of Object.values<any>(graphs.models)) {
    model.name = model.name.replace(/\.json$/, "");
  }
  graphs.models[REGISTRY_GRAPH_ID] = { name: "Registry" };
  writeJson(graphsFile, graphs);

  const modelDir = path.join(prebuild, "graphs/resource_models");
  const registry = readJson(path.join(modelDir, "Person.json"));
  Object.assign(registry.graph[0], { graphid: REGISTRY_GRAPH_ID, name: { en: "Registry" }, slug: "registry" });
  writeJson(path.join(modelDir, "Registry.json"), registry);

  const publicSources = readJson(path.join(prebuild, "prebuild.json")).sources
    .filter((source: any) => source.public)
    .map((source: any) => source.resources);
  for (const resourceFile of publicSources) {
    const file = path.join(workDir, resourceFile);
    const data = readJson(file);
    for (const resource of data.business_data.resources) {
      resource.__scopes = ["public"];
    }
    writeJson(file, data);
  }
  return workDir;
}

export async function inDir<T>(dir: string, run: () => Promise<T>): Promise<T> {
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    return await run();
  } finally {
    process.chdir(cwd);
  }
}

export function quietly<T>(run: () => Promise<T>): Promise<T> {
  const spies = (["log", "warn", "info"] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => {}));
  return run().finally(() => spies.forEach((spy) => spy.mockRestore()));
}

const workDirs: string[] = [];

export function trackedWorkDir(): string {
  const workDir = seedWorkDir();
  workDirs.push(workDir);
  return workDir;
}

export function removeWorkDirs() {
  workDirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
}
