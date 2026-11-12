import fs from "fs";
import { serialize as fgbSerialize } from "flatgeobuf/lib/mjs/geojson.js";
import type { FeatureCollection } from "geojson";
import type { Indexer } from "@starches/contracts";

import { buildFlatbush } from "./flatbush";
import { safeJsonParseFileSync } from "@starches/builder/safe-utils";
import { registriesToRegcode } from "@starches/builder/utils";
import { pagefindResult } from "@starches/pagefind/indexer/emitter";
import type { Asset } from "@starches/builder/types";
import { getLocations } from "./locations";

/** The `indexes.map` block of the site config: `join: "pagefind"` keys features on Pagefind hashes instead of record ids; `category` names the filter whose first value is a point's category; `slimFgb` writes slim features when joined (both read in locations.ts). */
export interface MapIndexConfig {
  join?: "pagefind";
  category?: string;
  slimFgb?: boolean;
}

/** Writes the register FlatGeoBuf files, the global features and the flatbush index, keyed on record ids or, when joined, on the pagefind hashes. */
export function spatialEmitter({ join, category, slimFgb }: MapIndexConfig = {}): Indexer {
  const key = join ? "pagefind" : "record";
  return {
    name: "spatial",
    formatVersion: 1,
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        join: { const: "pagefind", description: "Key map features on Pagefind hashes instead of record ids." },
        category: { type: "string", description: "The filter whose first value is each map point's category." },
        slimFgb: { type: "boolean", description: "When joined, write only what the map filters on and the hash to fetch the card by." },
      },
    },
    requires: join ? ["pagefind"] : [],
    async build(_entries, ctx) {
      const assetMetadata = ctx.preindex.assetMetadata as Asset[];
      const hashes = join ? pagefindResult(ctx, "the spatial emitter").hashes : null;
      const { permittedModels, filterNames } = ctx;
      const locations = assetMetadata.length > 0
        ? await getLocations(hashes, assetMetadata, ctx.includePrivate, { permittedModels, filterNames, category, slimFgb })
        : [];
      const outputDir = ctx.outDir;

      const fgbFiles: {[key: string]: string[]} = {};
      for (const file of await fs.promises.readdir("prebuild/fgb")) {
          if (!file.endsWith(".json")) continue;
          const [registry] = file.split("---");
          fgbFiles[registry] = fgbFiles[registry] || [];
          fgbFiles[registry].push(file);
      }
      await fs.promises.mkdir(`${outputDir}/fgb`, {"recursive": true});
      const registries: {[key: string]: number} = {};
      for (const [registry, filenames] of Object.entries(fgbFiles)) {
          const regcode = registriesToRegcode([registry]);
          registries[registry] = regcode;
          const points = filenames.reduce((acc: number[][], filename: string) => {
              const filePoints = safeJsonParseFileSync<number[][]>(`prebuild/fgb/${filename}`);
              return [...acc, ...filePoints];
          }, []);
          const geoJson: FeatureCollection = {
            "type": "FeatureCollection",
            "features": [{
              "type": "Feature",
              "properties": {
                "registry": registry,
                "regcode": regcode
              },
              "geometry": {
                "type": "MultiPoint",
                "coordinates": points
              }
            }]
          };
          fs.writeFileSync(
              `${outputDir}/fgb/${registry}.fgb`,
              fgbSerialize(geoJson)
          );
      }
      fs.writeFileSync(
          `${outputDir}/fgb/index.json`,
          JSON.stringify(registries)
      );

      await buildFlatbush(locations, outputDir);

      const located = locations.length > 0;
      return {
        outputs: {
          ...(located && {
            spatial: { path: "flatbush.bin", ids: "flatbush.json", key },
            features: { path: "fgb/global-assets.fgb" },
          }),
          registerFeatures: { path: "fgb/{registry}.fgb", index: "fgb/index.json" },
        },
        files: {
          ...(located && { spatial: "flatbush.bin", spatialIds: "flatbush.json", features: "fgb/global-assets.fgb" }),
          registerIndex: "fgb/index.json",
        },
        client: { key },
      };
    },
  };
}
