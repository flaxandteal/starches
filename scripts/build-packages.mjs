// Builds each publishable package's doors to dist/ (JS and .d.ts), the files its package.json `exports` give when published: node scripts/build-packages.mjs [name...]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// The builder (tsup) and the CLI (build-cli.mjs) build themselves.
const OWN_BUILD = new Set(["builder", "cli"]);

/** Each package that publishes doors through the "source" condition, with its source entries. */
function publishable() {
  const found = [];
  for (const entry of readdirSync("packages", { withFileTypes: true })) {
    const { name } = entry;
    if (!entry.isDirectory() || OWN_BUILD.has(name)) continue;
    const manifest = JSON.parse(readFileSync(join("packages", name, "package.json"), "utf8"));
    if (manifest.private) continue;
    const entries = Object.values(manifest.exports).map((door) => door.source);
    found.push({ name, dir: resolve("packages", name), entries });
  }
  return found;
}

async function buildPackage({ dir, entries }) {
  rmSync(join(dir, "dist"), { recursive: true, force: true });
  // Every bare import stays one, so a sibling package is reached through its own published doors.
  await build({
    entryPoints: entries.map((entry) => join(dir, entry)),
    outdir: join(dir, "dist"),
    outbase: join(dir, "src"),
    bundle: true,
    splitting: true,
    format: "esm",
    target: "es2022",
    packages: "external",
    chunkNames: "chunks/[name]-[hash]",
    logLevel: "error",
  });
  // Inside the repo, where tsc finds the @types packages.
  const tsconfig = join(mkdtempSync(resolve("node_modules/.cache/build-packages-")), "tsconfig.json");
  writeFileSync(tsconfig, JSON.stringify({
    extends: resolve("tsconfig.json"),
    compilerOptions: { noEmit: false, declaration: true, emitDeclarationOnly: true, outDir: join(dir, "dist"), rootDir: join(dir, "src"), types: ["node", "geojson"] },
    include: [join(dir, "src")],
  }));
  execFileSync(resolve("node_modules/.bin/tsc"), ["-p", tsconfig], { stdio: "inherit" });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2);
  for (const pkg of publishable()) {
    if (only.length > 0 && !only.includes(pkg.name)) continue;
    await buildPackage(pkg);
    console.log(`ok   ${pkg.name}`);
  }
}
