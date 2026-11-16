import fs from "fs";
import * as pagefind from "pagefind";
import { slugify } from 'alizarin/inline';
import { safeJsonParse } from "@starches/contracts/node";
import { addRegistries, type Asset, DEFAULT_LANGUAGE } from "@starches/builder/indexer";

export async function buildPagefind(
    { assetMetadata, registriesSet }: { assetMetadata: Asset[]; registriesSet: Set<string> },
    publicFolder: string,
    includePrivate: boolean,
    publicModels: string[],
    names: string[],
) {
    const { index } = await pagefind.createIndex();
    if (!index) {
      throw Error("Could not create pagefind index");
    }
    // await index.addDirectory({
    //     path: publicFolder
    // });
    const language = DEFAULT_LANGUAGE ?? "en";
    let recordCount = 0;
    const unmappedModels = new Set();
    const urls = new Set();
    
    for (const asset of assetMetadata) {
        if (!includePrivate && !publicModels.includes(asset.type)) {
            unmappedModels.add(asset.type);
            continue;
        }
        const registries = asset.meta.registries ? safeJsonParse<string[]>(asset.meta.registries, `asset ${asset.slug} registries`) : [];
        const designations = asset.meta.designations ? safeJsonParse<string[]>(asset.meta.designations, `asset ${asset.slug} designations`) : [];

        // Build filters object - start with built-in filters
        const filters: {[key: string]: string[]} = {
            tags: registries,
            designations: designations
        };

        for (const filterName of names) {
            filters[filterName] = asset.meta[filterName]
                ? safeJsonParse<string[]>(asset.meta[filterName], `asset ${asset.slug} ${filterName}`)
                : [];
        }

        const record = {
            url: `/asset/?slug=${asset.meta.slug}`,
            content: asset.content,
            language: language,
            filters: filters,
            meta: { title: asset.meta.title, slug: asset.meta.slug }
        };
        await index.addCustomRecord(record);

        recordCount += 1;
        urls.add(`${asset.meta.slug}`);
    }

    if (!includePrivate && unmappedModels.size) {
        console.log(
            "Not set to include private (non-public) models, so the only indexed models are:",
            publicModels.join(", ")
        );
        console.log(
            "The following models were seen and not indexed:",
            [...unmappedModels].sort().join(", ")
        );
    }

    addRegistries([...registriesSet].map((registry) => slugify(registry)));

    console.log(`Indexed ${recordCount} assets in pagefind`);

    await fs.promises.rm(`${publicFolder}/pagefind`, { recursive: true, force: true });
    await index.writeFiles({
        outputPath: `${publicFolder}/pagefind`
    });
    // Each call rebuilds the index in memory, so the emitter reads the hashes from this one.
    const catalogue = await index.getIndexCatalogue();
    console.log("Added", catalogue?.entries?.length ?? 0, "entries in catalogue");

    return { catalogue };
}
