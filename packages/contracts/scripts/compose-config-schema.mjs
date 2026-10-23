// Composes packages/*/schemas/config.part.json into the site config schema. `--check` exits 1 when the committed file is stale.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = "packages/contracts/schemas/config.schema.json";
const COMMENT = "Composed from packages/*/schemas/config.part.json by compose-config-schema.mjs; edit the parts.";

// Takes [{ path, json }] with core first; throws when two parts declare the same key.
export function composeConfigSchema(fragments) {
  const [core, ...others] = fragments;
  const schema = { $comment: COMMENT, ...core.json, properties: {}, $defs: {} };
  const owner = { properties: {}, $defs: {} };
  for (const { path, json } of fragments) {
    for (const [keyword, value] of Object.entries(json)) {
      if (path !== core.path && keyword !== "properties" && keyword !== "$defs") {
        throw new Error(`${path} sets "${keyword}"; only the core part may`);
      }
      if (keyword !== "properties" && keyword !== "$defs") continue;
      for (const [name, def] of Object.entries(value)) {
        if (owner[keyword][name]) throw new Error(`${name} is declared by ${owner[keyword][name]} and ${path}`);
        owner[keyword][name] = path;
        schema[keyword][name] = def;
      }
    }
  }
  if (Object.keys(schema.$defs).length === 0) delete schema.$defs;
  return schema;
}

export function readFragments() {
  const parts = readdirSync(join(root, "packages"))
    .filter((dir) => dir !== "core")
    .sort()
    .map((dir) => `packages/${dir}/schemas/config.part.json`);
  return ["packages/core/schemas/config.part.json", ...parts].flatMap((path) => {
    try {
      return [{ path, json: JSON.parse(readFileSync(join(root, path), "utf8")) }];
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
      throw error;
    }
  });
}

export function composedText() {
  return JSON.stringify(composeConfigSchema(readFragments()), null, 2) + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = composedText();
  if (process.argv.includes("--check")) {
    if (readFileSync(join(root, OUT), "utf8") !== text) {
      console.error(`${OUT} is stale; run node packages/contracts/scripts/compose-config-schema.mjs`);
      process.exit(1);
    }
  } else {
    writeFileSync(join(root, OUT), text);
  }
}
