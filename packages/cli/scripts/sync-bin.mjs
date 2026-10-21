// Writes package.json `bin` from brand.cliName, so the bin name is set in one place.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brand } from "@starches/contracts";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
const pkg = JSON.parse(readFileSync(file, "utf8"));
pkg.bin = { [brand.cliName]: "dist/bin.js" };
writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
