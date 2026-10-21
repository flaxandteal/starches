import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { brand } from '@starches/contracts';
import { client, graphManager, staticStore, staticTypes, RDM, initWasm } from 'alizarin';

const require = createRequire(import.meta.url);
const prebuild = path.join(path.dirname(require.resolve(`${brand.npmScope}/fixtures/package.json`)), 'data/prebuild') + '/';

export const PLACE_GRAPH = '1878a189-d21a-5c1a-8eb1-e609b97abe70';
export const placeGraphJson = JSON.parse(fs.readFileSync(prebuild + 'graphs/resource_models/Place.json', 'utf8'));
export const cases: Record<string, { key: string; resourceinstanceid?: string }[]> = JSON.parse(
  fs.readFileSync(path.join(prebuild, '../cases.json'), 'utf8')
);

/** Resource ids of a case in cases.json. */
export function caseIds(name: string): string[] {
  return cases[name].flatMap((entry) => (entry.resourceinstanceid ? [entry.resourceinstanceid] : []));
}

/** Resource ids in the public Place fixture file, which are the ones loadFixtures makes available. */
export const publicIds: string[] = JSON.parse(fs.readFileSync(prebuild + 'business_data/place-public.json', 'utf8'))
  .business_data.resources.flatMap((r: any) => (r.resourceinstance?.resourceinstanceid ? [r.resourceinstance.resourceinstanceid] : []));

let loaded: Promise<typeof graphManager> | undefined;

/** Loads the fixture Place model, its concept collections and the public Place resources into Alizarin. */
export function loadFixtures(): Promise<typeof graphManager> {
  loaded ??= load();
  return loaded;
}

async function load() {
  await initWasm();

  // One fixture record has no resourceinstanceid, which Alizarin cannot parse, so it is dropped from the copy it loads.
  const source = JSON.parse(fs.readFileSync(prebuild + 'business_data/place-public.json', 'utf8'));
  source.business_data.resources = source.business_data.resources.filter((r: any) => r.resourceinstance?.resourceinstanceid);
  const recordsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'templates-fixtures-')), 'place-public.json');
  fs.writeFileSync(recordsFile, JSON.stringify(source));

  const archesClient = new client.ArchesClientLocal({
    allGraphFile: () => prebuild + 'graphs.json',
    graphIdToGraphFile: () => prebuild + 'graphs/resource_models/Place.json',
    graphToGraphFile: (g: any) => prebuild + `graphs/resource_models/${g.name}.json`,
    graphIdToResourcesFiles: async function* () {
      yield recordsFile;
    },
    collectionIdToFile: (id: string) => prebuild + `reference_data/collections/${id}.json`,
  });
  (archesClient as any).fs = fs;
  graphManager.archesClient = archesClient;
  staticStore.archesClient = archesClient;
  RDM.archesClient = archesClient;

  const collections = prebuild + 'reference_data/collections/';
  for (const file of fs.readdirSync(collections)) {
    const json = JSON.parse(fs.readFileSync(collections + file, 'utf8'));
    const collection = new staticTypes.StaticCollection(json);
    RDM.addCollection(collection);
    collection.ensureInCache?.();
  }

  await graphManager.initialize({ graphs: null, defaultAllowAllNodegroups: true });
  await graphManager.loadGraph(PLACE_GRAPH, true);
  for await (const _ of staticStore.loadAll(PLACE_GRAPH)) {
    // loadAll fills the store as it iterates
  }
  return graphManager;
}
