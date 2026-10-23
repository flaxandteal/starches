// Writes packages/tokens/dist/default.css and tokens.json from the default token files.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Bundles src/build.ts into a temp file so Node can run it, and returns buildTokens() with the default tier files.
export async function loadBuildTokens() {
  const outfile = join(mkdtempSync(join(tmpdir(), "tokens-")), "build.mjs");
  await build({
    entryPoints: [join(root, "packages/tokens/src/build.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    tsconfig: join(root, "tsconfig.json"),
    logLevel: "error",
  });
  const { buildTokens } = await import(outfile);
  const read = (tier) => JSON.parse(readFileSync(join(root, "packages/tokens/src/default", `${tier}.json`), "utf8"));
  return () => buildTokens({ primitive: read("primitive"), semantic: read("semantic"), component: read("component") });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { css, tokens } = (await loadBuildTokens())();
  const dist = join(root, "packages/tokens/dist");
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, "default.css"), css);
  writeFileSync(join(dist, "tokens.json"), JSON.stringify(tokens, null, 2) + "\n");
}
