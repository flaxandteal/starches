// Fails if a workspace package imports outside itself by relative path, or imports a package its package.json does not declare.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WORKSPACES = ["packages", "adapters"];
// Fixed skip list, not a .gitignore parse: extend it if a package ignores other source dirs.
// `static` holds files a site serves as they are, never imported.
const SKIP = new Set(["node_modules", "dist", "target", "static"]);
// Tests run from the root, with the root's tooling.
const TESTS = new Set(["test", "tests"]);
const TEST_FILE = /\.test\.(ts|mjs)$/;
const SOURCE = /\.(ts|tsx|js|mjs)$/;
const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["']([^"']+)["']/g;
const TYPE_ONLY = /^\s*(?:import|export)\s+type\b/;
const DEPENDENCY_FIELDS = ["dependencies", "peerDependencies", "devDependencies"];

function sourceFiles(dir, skip = SKIP) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path, skip));
    else if (SOURCE.test(entry.name)) files.push(path);
  }
  return files;
}

function packageName(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

function importViolations(pkg, pkgDir) {
  const violations = [];
  for (const path of sourceFiles(pkgDir)) {
    const lines = readFileSync(path, "utf8").split("\n");
    lines.forEach((text, i) => {
      for (const match of text.matchAll(SPEC)) {
        const spec = match[1];
        if (!spec.startsWith(".")) continue;
        const target = resolve(dirname(path), spec);
        if (target !== pkgDir && !target.startsWith(pkgDir + sep)) {
          violations.push({ pkg, file: relative(pkgDir, path), line: i + 1, kind: "import", detail: `${spec} leaves the package` });
        }
      }
    });
  }
  return violations;
}

function dependencyViolations(pkg, pkgDir) {
  const file = join(pkgDir, "package.json");
  if (!existsSync(file)) return [{ pkg, kind: "package", detail: "has no package.json" }];
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  const declared = new Set([manifest.name, ...DEPENDENCY_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {}))]);
  const violations = [];
  for (const path of sourceFiles(pkgDir, new Set([...SKIP, ...TESTS]))) {
    if (TEST_FILE.test(path)) continue;
    const lines = readFileSync(path, "utf8").split("\n");
    lines.forEach((text, i) => {
      if (TYPE_ONLY.test(text)) return;
      for (const match of text.matchAll(SPEC)) {
        const spec = match[1];
        if (spec.startsWith(".") || spec.startsWith("node:") || spec.startsWith("/") || spec.includes("${")) continue;
        const name = packageName(spec);
        if (builtinModules.includes(name) || declared.has(name) || declared.has(`@types/${name}`)) continue;
        violations.push({ pkg, file: relative(pkgDir, path), line: i + 1, kind: "dependency", detail: `${name} is not in package.json` });
      }
    });
  }
  return violations;
}

export function findViolations(rootDir) {
  const violations = [];
  for (const workspace of WORKSPACES) {
    const dir = join(resolve(rootDir), workspace);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkg = `${workspace}/${entry.name}`;
      const pkgDir = join(dir, entry.name);
      violations.push(...importViolations(pkg, pkgDir), ...dependencyViolations(pkg, pkgDir));
    }
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const violations = findViolations(".");
  if (violations.length === 0) {
    console.log("ok");
  } else {
    for (const v of violations) {
      const where = v.file ? `${v.pkg}/${v.file}:${v.line}` : v.pkg;
      console.error(`${where} ${v.kind}: ${v.detail}`);
    }
    process.exit(1);
  }
}
