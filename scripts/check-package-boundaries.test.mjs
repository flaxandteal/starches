// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { findViolations } from "./check-package-boundaries.mjs";

const MANIFEST = { scripts: { build: "tsc", test: "vitest run" } };

function write(root, path, content) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function tree({ src = "export const a = 1;\n", omit = [], manifest = MANIFEST } = {}) {
  const root = mkdtempSync(join(tmpdir(), "boundaries-"));
  const files = {
    "package.json": JSON.stringify(manifest),
    "tsconfig.json": "{}",
    "vitest.config.ts": "export default {};",
    "README.md": "# a",
  };
  for (const [name, content] of Object.entries(files)) {
    if (!omit.includes(name)) write(root, `packages/a/${name}`, content);
  }
  write(root, "packages/a/src/index.ts", src);
  write(root, "packages/a/src/util.ts", "export const u = 1;\n");
  return root;
}

describe("findViolations", () => {
  it("passes a clean package", () => {
    expect(findViolations(tree())).toEqual([]);
  });

  it("reports an import into another package, with file and line", () => {
    const root = tree({ src: "const x = 1;\nimport { y } from '../../other/src/x';\n" });
    expect(findViolations(root)).toEqual([
      { pkg: "a", file: join("src", "index.ts"), line: 2, kind: "import", detail: "../../other/src/x leaves the package" },
    ]);
  });

  it("reports an import into the repo root", () => {
    const root = tree({ src: "export * from '../../../assets/y';\n" });
    const violations = findViolations(root);
    expect(violations).toHaveLength(1);
    expect(violations[0].detail).toContain("../../../assets/y");
  });

  it("reports dynamic import and require", () => {
    const root = tree({ src: "import('../../b/x');\nrequire('../../c/y');\n" });
    expect(findViolations(root).map((v) => v.line)).toEqual([1, 2]);
  });

  it("allows a package-name import and a relative import inside the package", () => {
    const root = tree({ src: "import { c } from '@starches/contracts';\nimport { u } from './util';\nimport { u as v } from '../src/util';\n" });
    expect(findViolations(root)).toEqual([]);
  });

  it("reports a missing README", () => {
    const violations = findViolations(tree({ omit: ["README.md"] }));
    expect(violations).toEqual([{ pkg: "a", file: "", line: 0, kind: "missing", detail: "README.md" }]);
  });

  it("reports a missing test config", () => {
    const violations = findViolations(tree({ omit: ["vitest.config.ts"] }));
    expect(violations).toHaveLength(1);
    expect(violations[0].detail).toContain("test config");
  });

  it("counts a jest config in package.json", () => {
    const root = tree({ omit: ["vitest.config.ts"], manifest: { ...MANIFEST, jest: { preset: "ts-jest" } } });
    expect(findViolations(root)).toEqual([]);
  });

  it("reports a missing build script", () => {
    const violations = findViolations(tree({ manifest: { scripts: { test: "x" } } }));
    expect(violations.map((v) => v.detail)).toEqual(["scripts.build in package.json"]);
  });
});
