// Validates a site config (JSON file or - for stdin), such as the site and page params merged from `hugo config --format json`. Prints each problem and exits 1 on errors.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function validateSiteConfig(raw) {
  const result = await build({
    stdin: {
      contents: `export { validateConfig } from "./packages/contracts/src/validate-config.ts";
export { normaliseHugoConfig } from "./adapters/hugo/config/normalise-config.ts";`,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
  });
  const { validateConfig, normaliseHugoConfig } = await import(`data:text/javascript,${encodeURIComponent(result.outputFiles[0].text)}`);
  return validateConfig(normaliseHugoConfig(raw).config);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = process.argv[2];
  if (!source) {
    console.error("usage: validate-site-config.mjs <json-file|->");
    process.exit(2);
  }
  const { errors, warnings } = await validateSiteConfig(JSON.parse(readFileSync(source === "-" ? 0 : source, "utf8")));
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(errors.length > 0 ? 1 : 0);
}
