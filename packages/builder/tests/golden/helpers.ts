import { jest } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
// The fixtures package shares the builder's npm scope, so a rename needs no change here.
const scope = require("../../package.json").name.split("/")[0];
const FIXTURE_PREBUILD = path.join(path.dirname(require.resolve(`${scope}/fixtures/package.json`)), "data/prebuild");
/** Copies the fixtures, as shipped, into a temp working directory. */
export function seedWorkDir(): string {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "golden-"));
  fs.cpSync(FIXTURE_PREBUILD, path.join(workDir, "prebuild"), { recursive: true });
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
