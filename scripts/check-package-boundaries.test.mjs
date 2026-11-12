// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { findViolations } from "./check-package-boundaries.mjs";

function write(root, path, content) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function tree({ src = "export const a = 1;\n", dependencies = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "boundaries-"));
  write(root, "packages/a/package.json", JSON.stringify({ name: "@x/a", dependencies }));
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
      { pkg: "packages/a", file: join("src", "index.ts"), line: 2, kind: "import", detail: "../../other/src/x leaves the package" },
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
    const root = tree({ src: "import { c } from '@starches/contracts';\nimport { u } from './util';\nimport { u as v } from '../src/util';\n", dependencies: { "@starches/contracts": "*" } });
    expect(findViolations(root)).toEqual([]);
  });
});

describe("findViolations, dependencies", () => {
  it("reports a package the package.json does not declare, by its name", () => {
    const root = tree({ src: "import { html } from 'lit/static-html.js';\nimport { x } from 'yaml';\n", dependencies: { yaml: "*" } });
    expect(findViolations(root)).toEqual([
      { pkg: "packages/a", file: join("src", "index.ts"), line: 1, kind: "dependency", detail: "lit is not in package.json" },
    ]);
  });

  it("allows Node builtins, type-only imports, @types packages and the package's own name", () => {
    const src = "import fs from 'fs';\nimport type { L } from 'lit';\nimport { type F } from 'geojson';\nimport { a } from '@x/a';\n";
    expect(findViolations(tree({ src, dependencies: { "@types/geojson": "*" } }))).toEqual([]);
  });

  it("checks side-effect imports and leaves the tests to the root", () => {
    const root = tree({ src: "import 'swiper/css';\n" });
    write(root, "packages/a/test/a.test.ts", "import { it } from 'vitest';\n");
    expect(findViolations(root).map((v) => v.detail)).toEqual(["swiper is not in package.json"]);
  });

  it("reports a package with no package.json", () => {
    const root = mkdtempSync(join(tmpdir(), "boundaries-"));
    write(root, "adapters/b/cli.ts", "export {};\n");
    expect(findViolations(root)).toEqual([{ pkg: "adapters/b", kind: "package", detail: "has no package.json" }]);
  });
});
