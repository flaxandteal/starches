// Renames the npm scope, package names and brand.ts slug fields. Dry run unless --apply.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND_PATH, escapeRegExp, packageRefPatterns, readBrand, trackedFiles } from "./name-patterns.mjs";

const SKIPPED = /(^|\/)(node_modules\/|\.claude\/|package-lock\.json$|yarn\.lock$|pnpm-lock\.yaml$|Cargo\.lock$)/;
const MANUAL = ["go.mod", "hugo.toml", "Dockerfile", "package-lock.json (run npm install)"];

// Returns the file rewrites, without writing; each change names the old and new reference.
export function planRename(root, newSlug, display) {
  const old = readBrand(root);
  const oldScope = `${old.npmScope}/`;
  const newScope = `@${newSlug}/`;
  const changes = [];
  const rewrites = [];

  for (const path of trackedFiles(root)) {
    if (SKIPPED.test(path) || path === BRAND_PATH) continue;
    const source = readFileSync(join(root, path), "utf8");
    let text = source;
    for (const pattern of packageRefPatterns(old.npmScope)) {
      text = text.replace(pattern, (match) => {
        const ref = match.match(new RegExp(`${escapeRegExp(oldScope)}[^"'\\s]+`))[0];
        changes.push({ path, from: ref, to: newScope + ref.slice(oldScope.length) });
        return match.replace(oldScope, newScope);
      });
    }
    if (path.endsWith("package.json")) {
      text = text.replace(`"name": "${old.slug}"`, () => {
        changes.push({ path, from: old.slug, to: newSlug });
        return `"name": "${newSlug}"`;
      });
    }
    if (text !== source) rewrites.push({ path, text });
  }

  const brandSource = readFileSync(join(root, BRAND_PATH), "utf8");
  let brandText = brandSource.replaceAll(old.slug, newSlug);
  if (display) brandText = brandText.replace(`name: "${old.name}"`, `name: "${display}"`);
  if (brandText !== brandSource) {
    changes.push({ path: BRAND_PATH, from: old.slug, to: newSlug });
    rewrites.push({ path: BRAND_PATH, text: brandText });
  }
  return { changes, rewrites };
}

export function applyRename(root, rewrites) {
  for (const { path, text } of rewrites) writeFileSync(join(root, path), text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const displayAt = args.indexOf("--display");
  const display = displayAt === -1 ? undefined : args[displayAt + 1];
  const newSlug = args.find((arg, i) => !arg.startsWith("--") && (displayAt === -1 || i !== displayAt + 1));
  if (!newSlug) {
    console.error('usage: rename.mjs <newSlug> [--display "New Name"] [--apply]');
    process.exit(1);
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const { changes, rewrites } = planRename(root, newSlug, display);
  for (const c of changes) console.log(`${c.path}: ${c.from} → ${c.to}`);
  if (process.argv.includes("--apply")) {
    applyRename(root, rewrites);
    console.log(`applied: ${rewrites.length} files`);
  } else {
    console.log(`dry run: ${rewrites.length} files would change; pass --apply to write`);
  }
  console.log(`manual follow-ups: ${MANUAL.join(", ")}`);
}
