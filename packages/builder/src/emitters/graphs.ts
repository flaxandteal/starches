import fs from "fs";
import path from "path";
import { createWKRM, ResourceModelWrapper, staticTypes } from "alizarin/inline";
import type { BuildContext, Indexer } from "@starches/contracts";

import { assetFunctions } from "../assets";
import { FOR_ARCHES } from "../config";
import { safeJsonParseFile } from "../safe-utils";

/** What the graphs emitter leaves in `ctx.shared.graphs` for later emitters and the manifest. */
export interface GraphsResult {
    models: ResourceModelWrapper<any>[];
    branches: Set<string>;
    branchesFound: Set<string>;
    allMeta: {[k: string]: {[k2: string]: staticTypes.StaticGraphMeta}};
    /** The raw graph files of the models, in load order. */
    modelGraphs: {graph: any[]}[];
}

/** A value an earlier emitter left in `ctx.shared`, or an error naming the emitter that asked too early. */
export function sharedResult<T>(ctx: BuildContext, key: string, asker: string): T {
    const result = ctx.shared[key] as T | undefined;
    if (!result) {
        throw new Error(`${asker} needs the ${key} emitter to run first: nothing in ctx.shared.${key}`);
    }
    return result;
}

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

/** Writes the permitted graphs and `_all.json`; the models it loads are what later emitters read. */
export function graphsEmitter({ definitionsDir }: { definitionsDir: string }): Indexer {
    return {
        name: "graphs",
        formatVersion: 1,
        configSchema: {},
        requires: [],
        async build(_entries, ctx) {
            const graphs = await loadGraphsFromDefinitions(definitionsDir, ctx.outDir);
            const processed = await processGraphs(graphs, `${ctx.outDir}/definitions`, ctx.includePrivate, ctx.minify);
            const modelGraphs = await Promise.all(
                graphs.filter((g) => g.type === 'models').map((g) => safeJsonParseFile<{ graph: any[] }>(g.filepath))
            );
            await fs.promises.writeFile(
                `${ctx.outDir}/definitions/graphs/_all.json`,
                JSON.stringify(processed.allMeta, null, 2)
            );
            ctx.shared.graphs = { ...processed, modelGraphs } satisfies GraphsResult;
            return {};
        },
    };
}
