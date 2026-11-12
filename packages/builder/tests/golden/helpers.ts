import { jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";
import { stringify } from "yaml";

const require = createRequire(import.meta.url);
// The fixtures package shares the builder's npm scope, so a rename needs no change here.
const scope = require("../../package.json").name.split("/")[0];
export const FIXTURE_PREBUILD = path.join(path.dirname(require.resolve(`${scope}/fixtures/package.json`)), "data/prebuild");
/** Copies the fixtures, as shipped, into a temp working directory. */
export function seedWorkDir(): string {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "golden-"));
  fs.cpSync(FIXTURE_PREBUILD, path.join(workDir, "prebuild"), { recursive: true });
  return workDir;
}

/** Moves the work dir's prebuild JSON config into one site.yaml, deleting the JSON files, as a site migrated off them would. */
export function moveToSiteYaml(workDir: string, edit: (config: any) => void = () => {}): void {
  const take = (name: string) => {
    const file = path.join(workDir, "prebuild", name);
    const json = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.rmSync(file);
    return json;
  };
  const config = take("prebuild.json");
  config.models = take("graphs.json").models;
  config.permissions = take("permissions.json");
  edit(config);
  fs.writeFileSync(path.join(workDir, "site.yaml"), stringify(config));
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
