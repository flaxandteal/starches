// Writes packages/tokens/dist/<theme>.css for every theme, and tokens.json, from the token files.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Bundles src/build.ts into a temp file so Node can run it, and returns buildTokens() with the token files read from disk.
export async function loadBuildTokens() {
  // Inside the repo, not tmpdir(): vite 6.4.5 refuses to load a module from outside the project root.
  const cache = join(root, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const outfile = join(mkdtempSync(join(cache, "tokens-")), "build.mjs");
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
  const src = join(root, "packages/tokens/src");
  const read = (path) => JSON.parse(readFileSync(join(src, path), "utf8"));
  const themes = {};
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== "default") themes[entry.name] = read(`${entry.name}/semantic.json`);
  }
  return () =>
    buildTokens({
      primitive: read("default/primitive.json"),
      semantic: read("default/semantic.json"),
      component: read("default/component.json"),
      themes,
      pairs: read("contrast-pairs.json"),
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { tokens, themes } = (await loadBuildTokens())();
  const dist = join(root, "packages/tokens/dist");
  mkdirSync(dist, { recursive: true });
  for (const [name, theme] of Object.entries(themes)) writeFileSync(join(dist, `${name}.css`), theme.css);
  const contrast = Object.fromEntries(Object.entries(themes).map(([name, theme]) => [name, theme.contrast]));
  writeFileSync(join(dist, "tokens.json"), JSON.stringify({ tokens, themes: contrast }, null, 2) + "\n");
}
