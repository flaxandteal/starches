// Writes src/generated/types.ts, schemas.ts and config-validate.js from schemas/*.json.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import standaloneCode from "ajv/dist/standalone/index.js";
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

// Precompiled, so the validator needs no runtime compiler (a strict CSP blocks new Function) and no imports.
const ajv = new Ajv({ allErrors: true, verbose: true, useDefaults: true, allowUnionTypes: true, code: { source: true, esm: true } });
ajv.addKeyword("x-legacyAliases");
const configSchema = JSON.parse(readFileSync(join(root, "schemas/config.schema.json"), "utf8"));
writeFileSync(join(root, "src/generated/config-validate.js"), standaloneCode(ajv, ajv.compile(configSchema)));
writeFileSync(
  join(root, "src/generated/config-validate.d.ts"),
  `import type { ErrorObject } from "ajv";
declare const validate: { (data: unknown): boolean; errors?: ErrorObject[] | null };
export default validate;
`,
);

// tsc does not copy .js files, so put the validator where the built validate-config.js imports it from.
mkdirSync(join(root, "dist/generated"), { recursive: true });
copyFileSync(join(root, "src/generated/config-validate.js"), join(root, "dist/generated/config-validate.js"));
