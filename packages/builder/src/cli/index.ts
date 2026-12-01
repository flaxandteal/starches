import fs from "fs";
import path from "path";
import { reindex } from "../reindex.ts";

export async function cli_index(definitions: string, preIndexDirectory: string, site: string, includePrivate: boolean, minify: boolean, strictOutputs: boolean = false, allowMissingIds: boolean = false) {
  const entries = await fs.promises.readdir(preIndexDirectory, { recursive: true });
  const preIndexFiles = entries
    .filter((entry) => entry.endsWith(".pi") && !entry.split(path.sep).some((part) => part.startsWith(".")))
    .map((entry) => path.join(preIndexDirectory, entry));
  for (const file of preIndexFiles) console.log("Added", file, "from pre-index");
  return reindex(preIndexFiles, definitions, site, includePrivate, minify, strictOutputs, allowMissingIds);
}
