// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const quartz = JSON.parse(readFileSync(join(root, "packages/contracts/test/fixtures/quartz-map-config.json"), "utf8"));
const dir = mkdtempSync(join(tmpdir(), "site-config-"));

function run(config) {
  const file = join(dir, "config.json");
  writeFileSync(file, JSON.stringify(config));
  return spawnSync("node", ["scripts/validate-site-config.mjs", file], { cwd: root, encoding: "utf8" });
}

describe("validate-site-config", () => {
  beforeAll(() => {
    execFileSync("npm", ["run", "build", "-w", "packages/contracts"], { cwd: root });
  }, 120000);

  it("passes the Quartz map config", () => {
    const result = run(quartz);
    expect(result.stderr).not.toContain("error:");
    expect(result.status).toBe(0);
  });

  it("fails a config whose default basemap matches no basemap and names the key", () => {
    const catalina = structuredClone(quartz);
    catalina.map_config.defaultbasemap = "missing";
    const result = run(catalina);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("error: map.defaultBasemap");
  });
});
