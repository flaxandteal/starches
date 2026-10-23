import fs from "fs";
import os from "os";
import path from "path";
import Flatbush from "flatbush";
import { serialize as fgbSerialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { IndexEntry } from "@starches/builder/types";
import { type FeatureCollection, type Feature } from "geojson";
import { reindexFgb } from "@starches/builder/native-reindex";

export async function buildFlatbush(locpairs: [IndexEntry, Feature][], outputDir: string, copyrightTerms?: string) {
    if (locpairs.length === 0) {
        console.warn("No locations found for Flatbush indexing");
        return;
    }
    const locations = locpairs.map((locpair: [IndexEntry, Feature]) => locpair[0]);
    const features = locpairs.map((locpair: [IndexEntry, Feature]) => locpair[1]);
    const geoJsonAll: FeatureCollection = {
      "type": "FeatureCollection",
      "features": features
    };
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fgb-reindex-"));
    try {
        const unindexedFgb = path.join(tmpDir, "global-assets-wo-index.fgb");
        fs.writeFileSync(unindexedFgb, fgbSerialize(geoJsonAll));
        await reindexFgb(
            unindexedFgb,
            `${outputDir}/fgb/global-assets.fgb`,
            'global-assets',
            copyrightTerms || "See site for copyright terms"
        );
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const flatbushIndex = new Flatbush(locations.length);
    locations.forEach((loc: IndexEntry) => {
        flatbushIndex.add(loc.loc[0], loc.loc[1], loc.loc[0], loc.loc[1])
    });
    flatbushIndex.finish();
    // Slow - move to preindex, or to ingestion.
    // const byCounty = groupByCounty(locations.map(loc => loc.loc));

    console.log(`Indexed ${locations.length} assets in flatbush`);

    fs.rmSync(`${outputDir}/flatbush.bin`, {force: true});
    fs.rmSync(`${outputDir}/flatbush.json`, {force: true});
    fs.rmSync(`${outputDir}/flatbushByCounty.json`, {force: true});
    fs.writeFileSync(
        `${outputDir}/flatbush.bin`,
        Buffer.from(flatbushIndex.data)
    );
    fs.writeFileSync(
        `${outputDir}/flatbush.json`,
        JSON.stringify(locations.map((loc: IndexEntry) => [loc.hash, loc.regcode, loc.category]))
    );
    // fs.writeFileSync(
    //     `${PUBLIC_FOLDER}/flatbushByCounty.json`,
    //     JSON.stringify(byCounty)
    // );
}

