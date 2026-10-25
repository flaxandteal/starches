import * as path from 'path';
import * as fs from "fs";
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { slugify } from 'alizarin/inline';
import { validatePathWithinBase } from './safe-utils';

export const REGISTRIES: string[] = [];

/** Adds unseen slugs and keeps REGISTRIES sorted, so regcode bits do not depend on read order. */
export function addRegistries(slugs: Iterable<string>): void {
  for (const slug of slugs) {
    if (!REGISTRIES.includes(slug)) {
      REGISTRIES.push(slug);
    }
  }
  REGISTRIES.sort();
}

// NOTE: FOR_ARCHES, CHUNK_SIZE_CHARS, DEFAULT_LANGUAGE are now in config.ts
// Import from './config' instead.

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const STARCHES_UTILS_BIN = `${SCRIPT_DIR}/../starches-rs`;

/**
 * Get all matching files for a relative regex.
 */
export async function *getFilesForRegex(dir: string, regex: string): AsyncGenerator<string> {
  if (!regex.startsWith(dir)) {
    console.warn(`The directory ${dir} does not appear to contain ${regex}`);
    return;
  }
  async function *walk(subdir: string): AsyncGenerator<string> {
    for await (const entry of await fs.promises.opendir(subdir)) {
      const entryname = path.join(subdir, entry.name);
      if (entry.isDirectory()) yield* walk(entryname);
      else if (entry.isFile() && entryname.match(regex)) {
        if (validatePathWithinBase(entryname, dir)) {
          console.debug("Found", entryname);
          yield entryname;
        } else {
          console.warn(`Found ${entryname} outside ${dir}, skipping`);
        }
      }
    }
  }
  yield* walk(dir);
}

export function registriesToRegcode(registries: string[]) {
  return registries.map((r: string) => REGISTRIES.indexOf(slugify(r))).reduce((acc: number, n: number) => {
    if (n >= 0) {
      acc += 2**n;
    }
    return acc;
  }, 0);
}
