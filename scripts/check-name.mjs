// Fails if any tracked file uses the product name more often than scripts/name-baseline.json allows.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND_PATH, escapeRegExp, readBrand, stripPackageRefs, trackedFiles } from "./name-patterns.mjs";

const BASELINE = "scripts/name-baseline.json";
const LOCK_FILES = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Cargo.lock"]);

function isSkipped(path) {
  const name = basename(path);
  return (
    path.split("/").includes("node_modules") ||
    path.startsWith(".claude/") ||
    path === BRAND_PATH ||
    path === BASELINE ||
    LOCK_FILES.has(name) ||
    name === "LICENSE" ||
    name.startsWith("CHANGELOG")
  );
}

export function countOccurrences(root) {
  const { slug, npmScope } = readBrand(root);
  const name = new RegExp(escapeRegExp(slug), "gi");
  const counts = {};
  for (const path of trackedFiles(root)) {
    if (isSkipped(path)) continue;
    const buffer = readFileSync(join(root, path));
    if (buffer.includes(0)) continue;
    let count = 0;
    for (const line of buffer.toString("utf8").split("\n")) {
      count += (stripPackageRefs(line, npmScope).match(name) ?? []).length;
    }
    if (count > 0) counts[path] = count;
  }
  return counts;
}

export function overBaseline(counts, baseline) {
  const over = [];
  for (const [path, now] of Object.entries(counts)) {
    const allowed = baseline[path] ?? 0;
    if (now > allowed) over.push({ path, baseline: allowed, now });
  }
  return over;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const counts = countOccurrences(root);
  if (process.argv.includes("--update-baseline")) {
    const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(join(root, BASELINE), JSON.stringify(sorted, null, 2) + "\n");
    console.log(`baseline updated: ${Object.keys(sorted).length} files`);
  } else {
    const over = overBaseline(counts, JSON.parse(readFileSync(join(root, BASELINE), "utf8")));
    if (over.length === 0) {
      console.log("ok");
    } else {
      const lines = over.map((o) => `${o.path}: baseline ${o.baseline}, now ${o.now}`);
      console.error(`Literal product name added; use brand.ts instead:\n${lines.join("\n")}`);
      process.exit(1);
    }
  }
}
