import { describe, expect, it } from "@jest/globals";
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const builderDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("precompileTemplates", () => {
  it("says it is retired and fails", () => {
    const result = spawnSync(process.execPath, ["dist/index.js", "precompileTemplates"], { cwd: builderDir, encoding: "utf8" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("precompileTemplates is retired");
  });
});
