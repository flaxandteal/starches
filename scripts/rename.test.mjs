// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyRename, planRename } from "./rename.mjs";

const FILES = {
  "packages/contracts/src/brand.ts":
    'export const brand = Object.freeze({\n  name: "Starches",\n  slug: "starches",\n  cssPrefix: "--starches",\n  npmScope: "@starches",\n});\n',
  "package.json": '{ "name": "starches" }\n',
  "packages/contracts/package.json": '{ "name": "@starches/contracts" }\n',
  "packages/builder/package.json": '{ "name": "@starches/builder", "dependencies": { "@starches/contracts": "*" } }\n',
  "packages/builder/src/a.ts": "import { brand } from '@starches/contracts';\n",
  "package-lock.json": '"@starches/contracts": {}\n',
};

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "rename-"));
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["add", "-A"], { cwd: dir });
  return dir;
}

const read = (dir, path) => readFileSync(join(dir, path), "utf8");

describe("planRename", () => {
  it("lists package names and import specifiers, and writes nothing", () => {
    const dir = repo();
    const { changes } = planRename(dir, "foo", "Foo");
    const pairs = changes.map((c) => `${c.path}: ${c.from} → ${c.to}`);
    expect(pairs).toContain("packages/contracts/package.json: @starches/contracts → @foo/contracts");
    expect(pairs).toContain("packages/builder/package.json: @starches/builder → @foo/builder");
    expect(pairs).toContain("packages/builder/package.json: @starches/contracts → @foo/contracts");
    expect(pairs).toContain("packages/builder/src/a.ts: @starches/contracts → @foo/contracts");
    expect(pairs).toContain("package.json: starches → foo");
    for (const [path, text] of Object.entries(FILES)) expect(read(dir, path)).toBe(text);
  });

  it("rewrites files and brand.ts when applied, and leaves the lock file", () => {
    const dir = repo();
    const { rewrites } = planRename(dir, "foo", "Foo");
    applyRename(dir, rewrites);
    expect(read(dir, "packages/contracts/package.json")).toContain('"@foo/contracts"');
    expect(read(dir, "packages/builder/package.json")).toContain('"@foo/contracts": "*"');
    expect(read(dir, "packages/builder/src/a.ts")).toContain("from '@foo/contracts'");
    expect(read(dir, "package.json")).toContain('"name": "foo"');
    const brand = read(dir, "packages/contracts/src/brand.ts");
    expect(brand).toContain('name: "Foo"');
    expect(brand).toContain('slug: "foo"');
    expect(brand).toContain('cssPrefix: "--foo"');
    expect(brand).toContain('npmScope: "@foo"');
    expect(read(dir, "package-lock.json")).toBe(FILES["package-lock.json"]);
  });
});
