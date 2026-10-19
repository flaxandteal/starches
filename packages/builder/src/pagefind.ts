import "../scripts/setup-pagefind-env.js";
import fs from "fs";
import * as pagefind from "pagefind";
import { slugify } from 'alizarin/inline';
import { addRegistries } from "./utils";
import { DEFAULT_LANGUAGE } from "./config";
import { safeJsonParse, safeJsonParseFile } from './safe-utils';
import type { PrebuildConfiguration } from './types';
import { assetFunctions } from "./assets";
import { searchDefinitionFor } from "./search-definition";

export async function buildPagefind(files: string[] | null, publicFolder: string, includePrivate: boolean = false) {
    const config = await safeJsonParseFile<PrebuildConfiguration>("prebuild/prebuild.json");
    const { index } = await pagefind.createIndex();
    if (!index) {
      throw Error("Could not create pagefind index");
    }
    // await index.addDirectory({
    //     path: publicFolder
    // });
    console.log("loading", files ? `${files.length} files` : 'all');
    const loadedFiles = files ? files : await fs.promises.readdir('prebuild/preindex').then(
      (files) => files.filter(f => f.endsWith('.pi')).map(f => `prebuild/preindex/${f}`)
    );
    const assetMetadata = (await Promise.all(
      loadedFiles.map(f => safeJsonParseFile(f))
    )).flat();
    console.log("loaded", assetMetadata.length);

    const language = DEFAULT_LANGUAGE ?? "en";
    const registriesSet: Set<string> = new Set();
    let recordCount = 0;
    const unmappedModels = new Set();
    await assetFunctions.initialize();
    const publicModels = assetFunctions.getPermittedModels()
    const urls = new Set();
    
    for (const asset of assetMetadata) {
        if (!includePrivate && !publicModels.includes(asset.type)) {
            unmappedModels.add(asset.type);
            continue;
        }
        const registries = asset.meta.registries ? safeJsonParse<string[]>(asset.meta.registries, `asset ${asset.slug} registries`) : [];
        for (const registry of registries) {
            registriesSet.add(registry);
        }
        const designations = asset.meta.designations ? safeJsonParse<string[]>(asset.meta.designations, `asset ${asset.slug} designations`) : [];

        // Build filters object - start with built-in filters
        const filters: {[key: string]: string[]} = {
            tags: registries,
            designations: designations
        };

        // Add any configured custom filters (from top-level and graphSettings)
        const graphId = asset.meta.graphid;
        const gs = graphId ? config?.graphSettings?.[graphId] : undefined;

        // Resolve filters: graphSettings replaces top-level for this graph
        let resolvedFilters: {name: string}[];
        const searchDef = graphId ? await searchDefinitionFor(graphId) : null;
        if (searchDef?.filters) {
            resolvedFilters = Object.keys(searchDef.filters).map((name) => ({ name }));
        } else if (gs?.filters) {
            resolvedFilters = gs.filters;
        } else if (config?.filters && Array.isArray(config.filters)) {
            resolvedFilters = config.filters;
        } else {
            resolvedFilters = [];
        }

        for (const filterConfig of resolvedFilters) {
            const filterName = filterConfig.name;
            const filterValue = asset.meta[filterName]
                ? safeJsonParse<string[]>(asset.meta[filterName], `asset ${asset.slug} ${filterName}`)
                : [];

            filters[filterName] = filterValue;
        }

        // const regcode = registriesToRegcode(registries);
        const record = {
            url: `/asset/?slug=${asset.meta.slug}`,
            // Only taking a bit of the plaintext for now... RMV
            content: asset.content,
            language: language,
            // regcode: regcode, TODO
            filters: filters,
            meta: asset.meta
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
    const catalogue = await index.getIndexCatalogue();
    console.log("Added", catalogue?.entries?.length ?? 0, "entries in catalogue");

    return { index, assetMetadata, registriesSet };
}
