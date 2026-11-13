// Shared by check-name.mjs and rename.mjs so the check and the rename agree on what a package reference is.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const BRAND_PATH = "packages/contracts/src/brand.ts";

export function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function readBrand(root) {
  const source = readFileSync(join(root, BRAND_PATH), "utf8");
  const brand = {};
  for (const match of source.matchAll(/(\w+):\s*"([^"]*)"/g)) {
    brand[match[1]] = match[2];
  }
  return brand;
}

// Package name, dependency key, import or test-mock specifier and Hugo mount target, for one npm scope.
export function packageRefPatterns(scope) {
  const ref = `${escapeRegExp(scope)}/[^"'\\s]+`;
  return [
    new RegExp(`"name"\\s*:\\s*"${ref}"`, "g"),
    new RegExp(`"${ref}"\\s*:`, "g"),
    new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\b(?:require|mock|doMock)\\s*\\(\\s*)["']${ref}["']`, "g"),
    new RegExp(`\\btarget\\s*=\\s*"assets/${ref}"`, "g"),
  ];
}

export function stripPackageRefs(line, scope) {
  let stripped = line;
  for (const pattern of packageRefPatterns(scope)) {
    stripped = stripped.replace(pattern, "");
  }
  return stripped;
}

export function trackedFiles(root) {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  return out.split("\0").filter(Boolean);
}
