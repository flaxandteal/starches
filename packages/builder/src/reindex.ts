import fs from "fs";
import path from "path";
import { serialize as fgbSerialize } from 'flatgeobuf/lib/mjs/geojson.js';
import { type FeatureCollection, type Feature } from "geojson";
import { createWKRM, ResourceModelWrapper, staticTypes, graphManager, staticStore } from 'alizarin/inline';

import { IndexEntry } from "./types";
import { catalogueHashes, getLocations } from "./locations";
import { checkIdentities, idsEntries, writeIds } from "./ids";
import { buildPagefind } from "./pagefind";
import { buildFlatbush } from "./flatbush";
import { Asset } from "./types";
import { registriesToRegcode } from "./utils";
import { validateOutputs } from "@starches/contracts/node";
import { buildManifest, writeManifest } from "./manifest";
import { compilePagePlans } from "./page-plans";
import { CARD_BUDGET_BYTES, cardSchema, meanCardBytes, searchDefinitionFor, type CardField } from "./search-definition";
import { FOR_ARCHES, CHUNK_SIZE_CHARS } from "./config";
import { safeJsonParseFile, safeJsonParseFileSync, safeJoinPath } from "./safe-utils";
import { assetFunctions } from "./assets";
import { initAlizarin } from "./alizarin-client";

interface GraphInfo {
    type: string;
    filepath: string;
    graph: staticTypes.StaticGraph;
    location: string;
}

/**
 * Load graph definitions from the definitions directory
 */
async function loadGraphsFromDefinitions(definitionsDir: string, outputDir: string): Promise<GraphInfo[]> {
    const destination = `${outputDir}/definitions`;
    const dir: [string, string][] = [
        ['models', path.join(definitionsDir, 'graphs', 'resource_models')],
    ];
    if (FOR_ARCHES) {
        dir.push(['branches', path.join(definitionsDir, 'graphs', 'branches')]);
    }

    const graphs: GraphInfo[] = [];
    for (const [type, location] of dir) {
        if (!fs.existsSync(location)) {
            continue;
        }
        for (const filename of (await fs.promises.readdir(location))) {
            if (!filename.endsWith('json') || filename.startsWith('_')) {
                continue;
            }
            const filePath = `${location}/${filename}`;
            const graphData = await safeJsonParseFile<{ graph: any[] }>(filePath);

            if (!graphData.graph || !Array.isArray(graphData.graph)) {
                throw new Error(`Invalid graph file ${filePath}: missing or invalid 'graph' array`);
            }
            if (graphData.graph.length !== 1) {
                throw new Error(`Invalid graph file ${filePath}: expected exactly 1 graph element, found ${graphData.graph.length}`);
            }

            const graph = graphData.graph[0];

            graphs.push({
                type: type,
                filepath: filePath,
                graph: new staticTypes.StaticGraph(graph),
                location: location
            });
        }
        const target = `${destination}/graphs/${path.basename(location)}`;
        await fs.promises.rm(target, {recursive: true, force: true});
        await fs.promises.mkdir(target, {"recursive": true});
    }

    return graphs;
}

/**
 * Build metadata object from graph
 */
function buildGraphMetadata(graph: staticTypes.StaticGraph): staticTypes.StaticGraphMeta {
    // Convert WASM object to plain JS object for property access
    const g = graph.toJSON();
    return new staticTypes.StaticGraphMeta({
        author: g["author"],
        cards: (g["cards"] ?? []).length,
        cards_x_nodes_x_widgets: (g["cards_x_nodes_x_widgets"] ?? []).length,
        color: g["color"],
        config: g["config"],
        deploymentdate: g["deploymentdate"],
        deploymentfile: g["deploymentfile"],
        functions_x_graphs: (g["functions_x_graphs"] ?? []).length,
        description: g["description"],
        edges: (g["edges"] ?? []).length,
        graphid: g["graphid"],
        iconclass: g["iconclass"],
        is_editable: g["is_editable"],
        isresource: g["isresource"],
        jsonldcontext: g["jsonldcontext"],
        name: g["name"],
        nodegroups: (g["nodegroups"] ?? []).length,
        nodes: (g["nodes"] ?? []).length,
        ontology_id: g["ontology_id"],
        // publication: g["publication"], -- TODO: sort out numeric user id
        relatable_resource_model_ids: g["relatable_resource_model_ids"] ?? [],
        resource_2_resource_constraints: g["resource_2_resource_constraints"],
        // Skip root - it's a complex nested object not needed for WKRM metadata
        slug: g["slug"],
        subtitle: g["subtitle"],
        template_id: g["template_id"],
        // version may be a number in the source JSON, but Rust expects a string
        version: g["version"] != null ? String(g["version"]) : undefined
    });
}

/**
 * Process graphs with permission filtering and pruning
 */
async function processGraphs(
    graphs: GraphInfo[],
    destination: string,
    includePrivate: boolean,
    minify: boolean=false
): Promise<{
    models: ResourceModelWrapper<any>[],
    branches: Set<string>,
    branchesFound: Set<string>,
    allMeta: {[k: string]: {[k2: string]: staticTypes.StaticGraphMeta}}
}> {
    const models: ResourceModelWrapper<any>[] = [];
    const branches: Set<string> = new Set();
    const branchesFound: Set<string> = new Set();
    const all: {[k: string]: {[k2: string]: staticTypes.StaticGraphMeta}} = {"models": {}};

    for (const {type, filepath, graph, location} of graphs) {
        const target = `${destination}/graphs/${path.basename(location)}`;
        const filename = path.basename(filepath);

        // Build metadata first - WKRM expects StaticGraphMeta (with counts), not full StaticGraph (with arrays)
        const meta = buildGraphMetadata(graph);
        // Ensure clean plain object for WASM deserialization
        const wkrm = createWKRM(meta);
        const rmw = new ResourceModelWrapper(wkrm, graph, undefined, true);
        let publicationId;
        const publicModels = assetFunctions.getPermittedModels()

        if (!includePrivate) {
            switch (type.toString()) {
                case 'models':
                    if (!publicModels.includes(wkrm.modelClassName)) {
                        continue;
                    }
                    break;
                case 'branches':
                    publicationId = (graph as any).publication?.publicationid;
                    if (!publicationId) {
                        console.warn("Branch", filename, "has no publication ID");
                    }
                    if (!publicationId || !branches.has(publicationId)) {
                        continue;
                    }
                    branchesFound.add(publicationId);
                    break;
                default:
                    throw Error(`Unknown graph type: ${type}`);
            }
        } else {
            console.warn("Building NON-PUBLIC reindex so including", type, wkrm.modelClassName);
        }

        // if (includePrivate || type == "branches") {
        //     // This does not require node filtering.
        // } else {
        //     const ngs = assetFunctions.getPermittedNodegroups(wkrm.modelClassName);
        //     if (!ngs) {
        //         console.warn("Not exporting", wkrm.modelClassName, "as no nodes available");
        //         continue;
        //     }
        //     rmw.setPermittedNodegroups(ngs);
        // }

        // rmw.pruneGraph(["e7362891-3b9a-46a9-a39d-2f03222771c4", "60000000-0000-0000-0000-000000000001"]);
        // Deep-copy the graph: WASM has .copy(), NAPI returns a plain object
        const rawGraph = rmw.graph;
        const prunedGraph = typeof rawGraph.copy === 'function' ? rawGraph.copy() : structuredClone(rawGraph);
        // Use graph name as filename so alizarin's graphToGraphFile (which
        // looks up `${graph.name}.json`) can find it reliably, regardless of
        // what the original prebuild filename was (e.g. Archive_Source vs ArchiveSource).
        const outputFilename = meta.name ? `${meta.name}.json` : filename;
        console.log("Loaded graph", target, outputFilename, filename !== outputFilename ? `(was ${filename})` : '');
        const graphJson = typeof prunedGraph.toJSON === 'function' ? prunedGraph.toJSON() : prunedGraph;
        await fs.promises.writeFile(`${target}/${outputFilename}`, JSON.stringify({
            graph: [graphJson],
            __scope: ['public']
        }, undefined, minify ? undefined : 2));

        if (type === "models") {
            models.push(rmw);
            all["models"][meta.graphid] = meta;
        }
        rmw.getBranchPublicationIds().forEach((branchId: string) => branchId && branches.add(branchId));
    }

    return { models, branches, branchesFound, allMeta: all };
}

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

/**
 * Generate resource index files (_{GRAPHID}.json) for each graph
 * These contain name and resourceinstanceid for each resource
 */
async function generateResourceIndexes(
    assetMetadata: Asset[],
    models: ResourceModelWrapper<any>[],
    outputDir: string,
    minify: boolean=false
): Promise<void> {
    await fs.promises.mkdir(`${outputDir}/definitions/business_data`, {"recursive": true});

    // Track resource summaries per graph for the index file
    const graphResourceSummaries: Map<string, Array<{resourceinstance: {name: string, resourceinstanceid: string, descriptors: {name: string, slug: string}, graph_id: string}}>> = new Map();
    const modelGraphIds = new Set(models.map(rmw => rmw.wkrm.graphId));

    await Promise.all(assetMetadata.map(async (asset) => {
        const businessDataDir = `${outputDir}/definitions/business_data`;
        const resourceFile = safeJoinPath(businessDataDir, `${asset.slug}.json`);
        if (!fs.existsSync(resourceFile)) {
            return;
        }

        // Get graphId from asset metadata, or fall back to reading from business data file
        let graphId = asset.meta.graphid;
        if (!graphId) {
            const resource = await safeJsonParseFile<any>(resourceFile);
            graphId = resource?.resourceinstance?.graph_id || "";
        }

        // Only include resources for models we're processing
        if (!modelGraphIds.has(graphId)) {
            return;
        }

        if (!graphResourceSummaries.has(graphId)) {
            graphResourceSummaries.set(graphId, []);
        }
        graphResourceSummaries.get(graphId)!.push({
            resourceinstance: {
                name: asset.meta.title || '',
                resourceinstanceid: asset.meta.resourceinstanceid,
                descriptors: {
                    name: asset.meta.title || '',
                    slug: asset.slug,
                },
                graph_id: graphId
            }
        });
    }));

    // Write index files for each graph (_{GRAPHID}.json)
    await Promise.all([...graphResourceSummaries].map(([graphId, summaries]) => {
        const indexData = {
            business_data: {
                resources: summaries
            }
        };
        return fs.promises.writeFile(
            `${outputDir}/definitions/business_data/_${graphId}.json`,
            JSON.stringify(indexData, null, minify ? undefined : 2)
        );
    }));

    console.log(`Generated ${graphResourceSummaries.size} resource index files`);
}

/**
 * Generate Arches business data files (chunked by model)
 */
async function generateArchesBusinessData(
    assetMetadata: Asset[],
    models: ResourceModelWrapper<any>[],
    outputDir: string
): Promise<void> {
    await fs.promises.mkdir(`${outputDir}/definitions/business_data`, {"recursive": true});
    const modelFileLengths: Map<string, number> = new Map();
    const modelBusinessData = new Map();
    const modelNames = new Map(models.map(rmw => {
        return [
            rmw.wkrm.graphId,
            rmw.wkrm.modelClassName
        ];
    }));
    const resources = await Promise.all(assetMetadata.map(async (asset) => {
        const businessDataDir = `${outputDir}/definitions/business_data`;
        const resourceFile = safeJoinPath(businessDataDir, `${asset.slug}.json`);
        if (!fs.existsSync(resourceFile)) {
            console.warn("Missing resource file", resourceFile, "referenced in metadata");
            return [0, undefined];
        }
        const content = await fs.promises.readFile(resourceFile, 'utf-8');
        const resource = await safeJsonParseFile(resourceFile);
        return [content.length, resource];
    }));
    for (const [contentLength, resource] of resources) {
        if (!resource) {
            continue;
        }
        const graphId = resource.resourceinstance.graph_id;
        const end = (modelFileLengths.get(graphId) || 0) + (contentLength as number);
        modelFileLengths.set(graphId, end);
        const chunk = Math.floor(end / CHUNK_SIZE_CHARS);
        let resourceFile = modelBusinessData.get(`${graphId}:${chunk}`);
        if (resourceFile === undefined) {
            resourceFile = {
                business_data: {resources: []}
            }
            modelBusinessData.set(`${graphId}:${chunk}`, resourceFile);
        }
        resourceFile.business_data.resources.push(resource);
    }

    // Write chunked business data files
    await Promise.all([...modelBusinessData].map(([code, businessData]) => {
        const [graphId, chunk] = code.split(':');
        if (businessData.business_data.resources.length === 0) {
            return;
        }
        const modelName = modelNames.get(graphId);
        if (!modelName) {
            console.warn("Found business data for unknown model", graphId);
            return;
        }
        return fs.promises.writeFile(`${outputDir}/definitions/business_data/${modelName}_${chunk}.json`, `
            {
                "business_data": {
                    "resources": [
                        ${businessData.business_data.resources.map((res: any) => JSON.stringify(res)).join(",\n")}
                    ]
                }
            }
        `);
    }));
}

/**
 * Generate FlatGeoBuf files for non-Arches mode
 */
async function generateFlatGeoBuf(
    outputDir: string,
    locations: [IndexEntry, Feature][]
): Promise<void> {
    let fgbFiles: {[key: string]: any} = {};
    fgbFiles = (await Promise.all(
      (await fs.promises.readdir('prebuild/fgb').then(
        (files) => files.filter(f => f.endsWith('.json'))
      ))
    )).reduce((acc, file) => {
        const [registry, _] = file.split('---');
        acc[registry] = acc[registry] || [];
        acc[registry].push(file);
        return acc;
    }, fgbFiles);
    await fs.promises.mkdir(`${outputDir}/fgb`, {"recursive": true});
    const registries: {[key: string]: number} = {};
    for (const [registry, filenames] of Object.entries(fgbFiles)) {
        const regcode = registriesToRegcode([registry]);
        registries[registry] = regcode;
        const points = filenames.reduce((acc: string[], filename: string) => {
            const filePath = `prebuild/fgb/${filename}`;
            const filePoints = safeJsonParseFileSync<string[]>(filePath);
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
}

/**
 * Resolve registry slugs to human-readable names via alizarin and write
 * the mapping as filter-labels.json alongside the pagefind index.
 */
async function generateFilterLabels(
    registriesSet: Set<string>,
    outputDir: string,
    includePrivate: boolean,
): Promise<Record<string, string>> {
    if (registriesSet.size === 0) return {};

    const modelFiles = assetFunctions.getModelFiles();

    // All business data files — alizarin filters by graph_id internally
    const businessDataFiles = (await fs.promises.readdir('prebuild/business_data'))
        .filter(f => f.endsWith('.json'))
        .map(f => `prebuild/business_data/${f}`);

    await initAlizarin(businessDataFiles, modelFiles);
    await graphManager.initialize({ graphs: null, eagerLoadGraphs: false, defaultAllowAllNodegroups: includePrivate });

    await graphManager.loadGraph("Registry", includePrivate);
    const RegistryModel = await graphManager.get("Registry", includePrivate);
    const registryGraphId = RegistryModel.wkrm.graphId;

    // Load business data into the registry and collect refs for Registry resources
    const registryRefs: Array<{ resourceinstanceid: string }> = [];
    const useWasmLoader = typeof staticStore.registry.loadFromBusinessDataBytes === 'function';

    for (const filename of businessDataFiles) {
        if (useWasmLoader) {
            const buffer = await fs.promises.readFile(filename);
            const refs = staticStore.registry.loadFromBusinessDataBytes(buffer, true, true);
            registryRefs.push(
                ...refs.filter((r: any) => r.graph_id === registryGraphId)
            );
        } else {
            const data = await safeJsonParseFile<any>(filename);
            const resources = data?.business_data?.resources;
            if (Array.isArray(resources)) {
                for (const r of resources) {
                    if (r.resourceinstance?.graph_id === registryGraphId) {
                        registryRefs.push({
                            resourceinstanceid: r.resourceinstance.resourceinstanceid,
                        });
                    }
                }
            }
        }
    }

    const slugToName: Record<string, string> = {};
    for (const ref of registryRefs) {
        const instance = await RegistryModel.find(ref.resourceinstanceid);
        const slug = await instance.getSlug();
        const name = await instance.getName();
        if (slug && name && registriesSet.has(slug)) {
            slugToName[slug] = name;
        }
    }

    const unresolved = [...registriesSet].filter(s => !slugToName[s]);
    if (unresolved.length > 0) {
        console.warn(
            `Could not resolve names for ${unresolved.length} registries:`,
            unresolved.join(', ')
        );
    }

    if (Object.keys(slugToName).length > 0) {
        await fs.promises.writeFile(
            `${outputDir}/pagefind/filter-labels.json`,
            JSON.stringify({ tags: slugToName }, null, 2)
        );
        console.log(
            `Generated filter-labels.json with ${Object.keys(slugToName).length} registry names`
        );
    }
    return slugToName;
}

/**
 * Check and report missing branches
 */
function checkMissingBranches(branches: Set<string>, branchesFound: Set<string>): void {
    const missingBranches = [...branches].filter(pubId => !branchesFound.has(pubId));
    if (missingBranches.length) {
        console.log("Branches missing (publication IDs):", ...missingBranches);
    }
}

/**
 * Main reindex function - coordinates the entire indexing process
 */
export async function reindex(
    files: string[] | null,
    definitionsDir: string,
    outputDir: string,
    includePrivate: boolean = false,
    minify: boolean=false,
    strictOutputs: boolean=false,
    allowMissingIds: boolean=false
): Promise<void> {
    console.log(`Reindex mode: ${FOR_ARCHES ? 'FOR_ARCHES (chunked Arches-importable output)' : 'normal (pagefind + FlatGeoBuf)'}`);

    // 1. Build search index and get locations
    const { index, assetMetadata, registriesSet } = await buildPagefind(files, outputDir, includePrivate);
    const locations = assetMetadata.length > 0
        ? await getLocations(index, assetMetadata, includePrivate)
        : [];

    if (assetMetadata.length === 0) {
        console.warn("No asset metadata was found");
    }

    await assetFunctions.initialize();
    checkIdentities(assetMetadata, allowMissingIds || assetFunctions.config?.allowMissingIds === true);

    // 2. Load and prepare graphs
    const graphs = await loadGraphsFromDefinitions(definitionsDir, outputDir);
    await assetFunctions.initialize();

    // 2b. Resolve registry slug→name mapping via alizarin
    const labels = await generateFilterLabels(registriesSet, outputDir, includePrivate);

    // 3. Process graphs with permissions
    const { models, branches, branchesFound, allMeta } = await processGraphs(
        graphs,
        `${outputDir}/definitions`,
        includePrivate,
        minify
    );

    // 3b. Compile page templates into plans
    const modelGraphs = await Promise.all(
        graphs.filter((g) => g.type === 'models').map((g) => safeJsonParseFile<{ graph: any[] }>(g.filepath))
    );
    const pagePlans = await compilePagePlans({ graphs: modelGraphs, outputDir });
    for (const warning of pagePlans.warnings) console.warn(`page template warning: ${warning}`);

    // 4. Write graph metadata
    await fs.promises.writeFile(
        `${outputDir}/definitions/graphs/_all.json`,
        JSON.stringify(allMeta, null, 2)
    );

    // 5. Copy reference data
    await copyReferenceData(models, outputDir, includePrivate, minify);

    // 6. Generate resource index files (always, regardless of mode)
    await generateResourceIndexes(assetMetadata, models, outputDir, minify);

    // 7. Generate format-specific outputs
    if (FOR_ARCHES) {
        await generateArchesBusinessData(assetMetadata, models, outputDir);
        checkMissingBranches(branches, branchesFound);
    } else {
        await generateFlatGeoBuf(outputDir, locations);
        const hashes = assetMetadata.length > 0 ? await catalogueHashes(index) : {};
        await writeIds(outputDir, idsEntries(locations, assetMetadata, hashes));
    }

    // 7b. Card schema per model, and a warning when its cards are heavy
    const cards: {[graphId: string]: CardField[]} = {};
    for (const [graphId, modelMeta] of Object.entries(allMeta.models)) {
        const def = await searchDefinitionFor(graphId);
        const graph = modelGraphs.map((g) => g.graph[0]).find((candidate) => candidate.graphid === graphId);
        if (!def?.card || !graph) continue;
        cards[graphId] = cardSchema(def, graph);
        const records = assetMetadata.filter((asset) => asset.meta.graphid === graphId).map((asset) => asset.meta);
        const mean = meanCardBytes(cards[graphId], records);
        if (mean > CARD_BUDGET_BYTES) {
            console.warn(`${(modelMeta as {name?: unknown}).name}: card values average ${Math.round(mean)} bytes per record, over the ${CARD_BUDGET_BYTES} byte budget`);
        }
    }

    // 8. Write the manifest and check our own output against it
    await writeManifest(outputDir, buildManifest({
        models: allMeta.models,
        labels,
        graphSettings: assetFunctions.config?.graphSettings,
        forArches: FOR_ARCHES,
        hasLocations: locations.length > 0,
        hasIds: !FOR_ARCHES,
        pagePlans: pagePlans.written,
        cards,
    }));
    const report = await validateOutputs(outputDir);
    for (const { file, message } of report.warnings) console.warn(`output warning: ${file}: ${message}`);
    for (const { file, message } of report.errors) console.error(`output error: ${file}: ${message}`);
    if (strictOutputs && report.errors.length > 0) {
        throw new Error(`${report.errors.length} output errors (see above)`);
    }
}
