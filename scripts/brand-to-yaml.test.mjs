// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brand } from "../packages/contracts/src/brand.ts";
import { brandToJson, brandToTs, brandToYaml } from "./brand-to-yaml.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("brand-to-yaml", () => {
  it("writes every brand field with its value", () => {
    execFileSync("node", ["scripts/brand-to-yaml.mjs"], { cwd: root });
    const yaml = readFileSync(join(root, "documentation/brand.yml"), "utf8");
    expect(Object.keys(brand).length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(brand)) {
      expect(yaml).toContain(`${key}: ${JSON.stringify(value)}\n`);
    }
  });

  it("keeps the committed assets/generated/brand.ts in step with brand.ts", () => {
    const committed = readFileSync(join(root, "assets/generated/brand.ts"), "utf8");
    expect(committed).toBe(brandToTs(brand));
    expect(committed).toContain(`manifestFile: ${JSON.stringify(brand.manifestFile)}`);
  });

  it("keeps the committed data/brand.json in step with brand.ts", () => {
    const committed = readFileSync(join(root, "data/brand.json"), "utf8");
    expect(committed).toBe(brandToJson(brand));
    expect(JSON.parse(committed).configElementId).toBe(brand.configElementId);
  });

  it("quotes values so a name with a colon stays one string", () => {
    expect(brandToYaml({ name: "Foo: Bar" })).toBe('name: "Foo: Bar"\n');
  });
});
