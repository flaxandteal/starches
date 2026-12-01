import { describe, expect, it } from "@jest/globals";
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const builderDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("built CLI", () => {
  it("starts and prints help", () => {
    const result = spawnSync(process.execPath, ["dist/index.js", "--help"], {
      cwd: builderDir,
      encoding: "utf8",
    });
    expect(result.stderr).not.toContain("Dynamic require");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Commands:");
  });

  it("refuses etl without its required options", () => {
    const result = spawnSync(process.execPath, ["dist/index.js", "etl"], { cwd: builderDir, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Missing required argument: file");
  });
});
