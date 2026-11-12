import fs from "fs";
import path from "path";
import type { ResourceModelWrapper } from "alizarin/inline";
import type { Indexer } from "@starches/contracts";

import { FOR_ARCHES } from "../config";
import { safeJsonParseFile, sharedResult } from "@starches/contracts/node";
import type { GraphsResult } from "./graphs";

/**
 * Copy reference data collections to output directory
 */
async function copyReferenceData(
    models: ResourceModelWrapper<any>[],
    outputDir: string,
    includePrivate: boolean,
    minify: boolean=false
): Promise<void> {
    const collections = 'prebuild/reference_data/collections';

    await fs.promises.rm(`${outputDir}/definitions/reference_data`, {recursive: true, force: true});
    await fs.promises.mkdir(`${outputDir}/definitions/reference_data/collections`, {"recursive": true});

    if (includePrivate && !FOR_ARCHES) {
        console.warn("Running without --include-xml as a NON-PUBLIC build, so including even unused collections");
        fs.cpSync(collections, `${outputDir}/definitions/reference_data/collections`, {recursive: true, dereference: true});
    } else {
        const xmls: {[key: string]: Set<string>} = {
            concepts: new Set(),
            collections: new Set()
        };
        const collectionCount = (await Promise.all(models.map((model: ResourceModelWrapper<any>) => {
            return model.getCollections(true).map(async (collectionId: string) => {
                const jsonFile = `${collections}/${collectionId}.json`;
                const xmlFile = `${collections}/${collectionId}.xml`;
                const hasJson = fs.existsSync(jsonFile);
                const hasXml = fs.existsSync(xmlFile);

                if (!hasJson && !hasXml) {
                    console.warn(`Collection ${collectionId} not found as .json or .xml, skipping`);
                    return;
                }

                const copies: Promise<void>[] = [];

                if (hasJson) {
                    const collection = await safeJsonParseFile(jsonFile);
                    if (FOR_ARCHES && collection.__source) {
                        const collectionSource = collection.__source.collection;
                        xmls.collections.add(collectionSource);
                        collection.__source = {
                            collection: path.basename(collectionSource),
                            concepts: [...collection.__source.concepts].map((s: string) => {
                                xmls.concepts.add(s);
                                return path.basename(s);
                            })
                        };
                    }
                    copies.push(fs.promises.writeFile(
                        `${outputDir}/definitions/reference_data/collections/${collectionId}.json`,
                        JSON.stringify(collection, undefined, minify ? undefined : 2),
                    ));
                }

                if (hasXml) {
                    copies.push(fs.promises.copyFile(
                        xmlFile,
                        `${outputDir}/definitions/reference_data/collections/${collectionId}.xml`,
                    ));
                }

                await Promise.all(copies);
            });
        }).flat())).length;

        if (includePrivate && FOR_ARCHES) {
            console.warn(`Running with --for-arches, so only copying the (${collectionCount}) referenced collections, included in used graphs`);
        } else {
            console.warn(`Building for PUBLIC, only including (${collectionCount}) referenced collections, but these are not essential, as required values should be cached`);
        }

        for (const [type, xmlSet] of Object.entries(xmls)) {
            await fs.promises.mkdir(`${outputDir}/definitions/reference_data/${type}`, {"recursive": true});
            await Promise.all([...xmlSet].map(async (xml: string): Promise<void> => {
                const xmlName = path.basename(xml);
                const xmlPath = path.join(collections, xml);
                if (!fs.existsSync(xmlPath)) {
                    console.log("Referenced", type, "missing, assuming in an upstream repo:", xml);
                } else {
                    fs.cpSync(xmlPath, `${outputDir}/definitions/reference_data/${type}/${xmlName}`);
                }
            }));
        }
    }
}

/** Copies the collections the models reference into definitions/reference_data. */
export const referenceDataEmitter: Indexer = {
    name: "reference-data",
    formatVersion: 1,
    configSchema: {},
    requires: [],
    async build(_entries, ctx) {
        const { models } = sharedResult<GraphsResult>(ctx, "graphs", "the reference-data emitter");
        await copyReferenceData(models, ctx.outDir, ctx.includePrivate, ctx.minify);
        return {};
    },
};
