// Fails if a package under packages/ imports outside itself by relative path or lacks what it needs to stand alone.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Fixed skip list, not a .gitignore parse: extend it if a package ignores other source dirs.
const SKIP = new Set(["node_modules", "dist", "target"]);
const SOURCE = /\.(ts|tsx|js|mjs)$/;
const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;

function sourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path));
    else if (SOURCE.test(entry.name)) files.push(path);
  }
  return files;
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

function missingFiles(pkg, pkgDir) {
  const missing = (detail) => ({ pkg, file: "", line: 0, kind: "missing", detail });
  const violations = [];
  const manifestPath = join(pkgDir, "package.json");
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
  if (!manifest) {
    violations.push(missing("package.json"));
  } else {
    for (const script of ["build", "test"]) {
      if (!manifest.scripts?.[script]) violations.push(missing(`scripts.${script} in package.json`));
    }
  }
  for (const name of ["tsconfig.json", "README.md"]) {
    if (!existsSync(join(pkgDir, name))) violations.push(missing(name));
  }
  const hasTestConfig =
    manifest?.jest ||
    readdirSync(pkgDir).some((name) => name.startsWith("vitest.config.") || name.startsWith("jest.config."));
  if (!hasTestConfig) violations.push(missing("test config (vitest.config.*, jest.config.* or jest in package.json)"));
  return violations;
}

export function findViolations(rootDir) {
  const packagesDir = join(resolve(rootDir), "packages");
  if (!existsSync(packagesDir)) return [];
  const violations = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgDir = join(packagesDir, entry.name);
    violations.push(...missingFiles(entry.name, pkgDir), ...importViolations(entry.name, pkgDir));
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const violations = findViolations(".");
  if (violations.length === 0) {
    console.log("ok");
  } else {
    for (const v of violations) {
      const where = v.file ? `packages/${v.pkg}/${v.file}:${v.line}` : `packages/${v.pkg}`;
      console.error(`${where} ${v.kind}: ${v.detail}`);
    }
    process.exit(1);
  }
}
