// Writes documentation/brand.yml from brand.ts so the docs build reads the product name from one place.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readBrand } from "./name-patterns.mjs";

export function brandToYaml(brand) {
  return Object.entries(brand)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}\n`)
    .join("");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  writeFileSync(join(root, "documentation/brand.yml"), brandToYaml(readBrand(root)));
}
