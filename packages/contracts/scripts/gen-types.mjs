// Writes src/generated/types.ts and schemas.ts from schemas/*.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(root, "schemas")).filter((f) => f.endsWith(".schema.json")).sort();

const camel = (name) => name.replace(/\.schema\.json$/, "").replace(/-(\w)/g, (_, c) => c.toUpperCase());

let types = "";
let schemas = "";
for (const file of files) {
  const schema = JSON.parse(readFileSync(join(root, "schemas", file), "utf8"));
  types += await compile(schema, schema.title, { bannerComment: "", unreachableDefinitions: true, strictIndexSignatures: true });
  schemas += `export const ${camel(file)}Schema = ${JSON.stringify(schema, null, 2)} as const;\n\n`;
}

mkdirSync(join(root, "src/generated"), { recursive: true });
writeFileSync(join(root, "src/generated/types.ts"), types);
writeFileSync(join(root, "src/generated/schemas.ts"), schemas);
