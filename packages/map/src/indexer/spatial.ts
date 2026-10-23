import fs from "fs";
import { serialize as fgbSerialize } from "flatgeobuf/lib/mjs/geojson.js";
import type { FeatureCollection } from "geojson";
import type { Indexer } from "@starches/contracts";

import { buildFlatbush } from "./flatbush";
import { safeJsonParseFileSync } from "@starches/builder/safe-utils";
import { registriesToRegcode } from "@starches/builder/utils";
import { pagefindResult } from "@starches/pagefind/indexer/emitter";

/** Writes the register FlatGeoBuf files, the global features and the flatbush index; needs the pagefind hashes. */
export const spatialEmitter: Indexer = {
  name: "spatial",
  formatVersion: 1,
  configSchema: {},
  requires: ["pagefind"],
  async build(_entries, ctx) {
    const { locations } = pagefindResult(ctx, "the spatial emitter");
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
          spatial: { path: "flatbush.bin", ids: "flatbush.json" },
          features: { path: "fgb/global-assets.fgb" },
        }),
        registerFeatures: { path: "fgb/{registry}.fgb", index: "fgb/index.json" },
      },
      files: {
        ...(located && { spatial: "flatbush.bin", spatialIds: "flatbush.json", features: "fgb/global-assets.fgb" }),
        registerIndex: "fgb/index.json",
      },
      client: {},
    };
  },
};
