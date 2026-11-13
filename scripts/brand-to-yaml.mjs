// Writes documentation/brand.yml and data/brand.json from brand.ts, so the docs build and Hugo layouts read the product name from one place.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readBrand } from "./name-patterns.mjs";

export function brandToYaml(brand) {
  return Object.entries(brand)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}\n`)
    .join("");
}

export function brandToJson(brand) {
  return `${JSON.stringify(brand, null, 2)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const brand = readBrand(root);
  writeFileSync(join(root, "documentation/brand.yml"), brandToYaml(brand));
  writeFileSync(join(root, "data/brand.json"), brandToJson(brand));
}
