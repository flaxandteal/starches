// Bundles the CLI into one file and writes its package.json `bin` from brand.cliName.
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { readBrand } from "./name-patterns.mjs";
import { workspaceAliases } from "./verify.mjs";

const bin = "packages/cli/dist/bin.js";
await build({
  entryPoints: ["packages/cli/src/bin.ts"],
  outfile: bin,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  alias: {
    ...workspaceAliases(),
    "@starches/hugo-adapter": resolve("adapters/hugo/cli.ts"),
    "@starches/plain-adapter": resolve("adapters/plain/cli.ts"),
  },
  logLevel: "error",
});
chmodSync(bin, 0o755);

const file = "packages/cli/package.json";
const pkg = JSON.parse(readFileSync(file, "utf8"));
pkg.bin = { [readBrand(".").cliName]: "dist/bin.js" };
writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
