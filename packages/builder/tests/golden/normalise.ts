import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import Flatbush from "flatbush";
import { deserialize } from "flatgeobuf/lib/mjs/geojson.js";

const PAGEFIND_HEADER_BYTES = 12;

function readJson(file: string): any {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function listFiles(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
}

/** Pagefind records keyed by fragment hash, sorted by url. */
function pagefindFragments(siteDir: string): Map<string, any> {
  const dir = path.join(siteDir, "pagefind/fragment");
  const fragments = new Map<string, any>();
  for (const file of fs.readdirSync(dir)) {
    const body = gunzipSync(fs.readFileSync(path.join(dir, file))).subarray(PAGEFIND_HEADER_BYTES);
    fragments.set(path.basename(file, ".pf_fragment"), JSON.parse(body.toString("utf8")));
  }
  return fragments;
}

export function pagefindRecords(siteDir: string): any[] {
  return [...pagefindFragments(siteDir).values()].sort((a, b) => a.url.localeCompare(b.url));
}

/** Pagefind records whose meta is the full asset meta from the preindex, which Pagefind no longer carries. */
export function pagefindRecordsWithMeta(siteDir: string): any[] {
  const dir = path.join(siteDir, "../prebuild/preindex");
  const metaBySlug = new Map<string, any>();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".pi"))) {
    for (const asset of readJson(path.join(dir, file))) metaBySlug.set(asset.meta.slug, asset.meta);
  }
  return pagefindRecords(siteDir).map((record) => ({ ...record, meta: metaBySlug.get(record.meta.slug) }));
}

/** Features of every .fgb, without the positional id, with a slim feature's hash replaced by its record url, sorted by url. */
export async function fgbFeatures(siteDir: string): Promise<Record<string, any[]>> {
  const fragments = pagefindFragments(siteDir);
  const dir = path.join(siteDir, "fgb");
  const result: Record<string, any[]> = {};
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".fgb")).sort()) {
    const features: any[] = [];
    for await (const feature of deserialize(new Uint8Array(fs.readFileSync(path.join(dir, file))))) {
      delete (feature as any).id;
      const properties = (feature as any).properties;
      if (properties.hash) properties.hash = fragments.get(properties.hash)?.url ?? `UNKNOWN ${properties.hash}`;
      features.push(feature);
    }
    const url = (feature: any) => String(feature.properties.url ?? feature.properties.hash);
    features.sort((a, b) => url(a).localeCompare(url(b)));
    result[file] = features;
  }
  return result;
}

/** flatbush.json entries with the Pagefind hash replaced by the record url, plus the item count of flatbush.bin. */
export function flatbushIds(siteDir: string) {
  const fragments = pagefindFragments(siteDir);
  const entries: [string, number, string | null][] = readJson(path.join(siteDir, "flatbush.json"));
  const index = Flatbush.from(new Uint8Array(fs.readFileSync(path.join(siteDir, "flatbush.bin"))).buffer);
  return {
    count: index.numItems,
    // The builder writes these in a different order from run to run.
    ids: entries
      .map(([hash, regcode, category]) => [fragments.get(hash)?.url ?? `UNKNOWN ${hash}`, regcode, category] as [string, number, string | null])
      .sort((a, b) => a[0].localeCompare(b[0])),
  };
}

/** File list, the graph summary and the per-model resource indexes under definitions/. */
export function definitions(siteDir: string) {
  const dir = path.join(siteDir, "definitions");
  const files = listFiles(dir);
  const indexes: Record<string, any> = {};
  for (const file of files.filter((f) => path.basename(f).startsWith("_") && f.endsWith(".json"))) {
    const index = readJson(path.join(dir, file));
    // Resource order also varies between runs.
    index.business_data?.resources?.sort((a: any, b: any) =>
      String(a.resourceinstance?.resourceinstanceid).localeCompare(String(b.resourceinstance?.resourceinstanceid)));
    indexes[file] = index;
  }
  return { files, indexes };
}
