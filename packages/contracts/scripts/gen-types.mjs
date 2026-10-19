// Writes src/generated/types.ts, schemas.ts, config-runtime.ts (key shape, defaults, aliases for normaliseConfig) and config-validate.js from schemas/*.json.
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

const configSchema = JSON.parse(readFileSync(join(root, "schemas/config.schema.json"), "utf8"));

const deref = (node) => (node.$ref ? node.$ref.replace("#/", "").split("/").reduce((at, part) => at[part], configSchema) : node);

// A property can be declared on the schema itself or in the then-branch of a type-specific rule.
function declaredProperties(node) {
  const branches = [node, node.then, ...(node.allOf ?? []).map((rule) => rule.then)].filter(Boolean);
  return Object.assign({}, ...branches.map((branch) => deref(branch).properties));
}

// The key names the browser needs to restore Hugo's lowercased keys and spot unknown ones: 0 for a leaf or free-form map, [shape] for an array, {name: shape} for a closed object.
function shapeOf(node) {
  const here = deref(node);
  if (here.items) {
    const item = shapeOf(here.items);
    return item === 0 ? 0 : [item];
  }
  const declared = declaredProperties(here);
  if (Object.keys(declared).length === 0) return 0;
  return Object.fromEntries(Object.entries(declared).map(([name, child]) => [name, shapeOf(child)]));
}

function defaultsOf(node) {
  const out = {};
  for (const [name, child] of Object.entries(node.properties ?? {})) {
    if ("default" in child) out[name] = child.default;
    else if (Object.keys(defaultsOf(child)).length > 0) out[name] = defaultsOf(child);
  }
  return out;
}

writeFileSync(
  join(root, "src/generated/config-runtime.ts"),
  `export const configShape: any = ${JSON.stringify(shapeOf(configSchema))};
export const configDefaults: Record<string, any> = ${JSON.stringify(defaultsOf(configSchema))};
export const legacyAliases: Record<string, string> = ${JSON.stringify(configSchema["x-legacyAliases"])};
`,
);

// Precompiled, so the validator needs no runtime compiler (a strict CSP blocks new Function) and no imports.
const ajv = new Ajv({ allErrors: true, useDefaults: true, allowUnionTypes: true, code: { source: true, esm: true } });
ajv.addKeyword("x-legacyAliases");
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
