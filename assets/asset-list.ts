import { client, RDM, graphManager, staticStore, viewModels, wasmReady, slugify } from './alizarin-loader';
import { createRecords, type AlizarinExports, type LoadedRecord, type RecordMetadata } from '@starches/core/alizarin';
import { debug } from './debug';
import { definitionsClient, loadManifest, recordIndexPath } from './manifest';

interface AssetUrlParams {
  model: string;
  publicView: boolean;
}

// URL parameter parsing (distinct from search context params)
function parseAssetUrlParams(): AssetUrlParams {
  const urlParams = new URLSearchParams(window.location.search);
  const model = urlParams.get("model");

  if (!model) {
    debug("No model provided in URL");
  } else if (model !== slugify(model)) {
    debug("Slug does not match slugified form:", model, "->", slugify(model));
  }

  return {
    model: model || '',
    publicView: urlParams.get("full") === "true"
  };
}

async function loadGraphManager(): Promise<typeof graphManager> {
  const records = createRecords(
    { client, graphManager, staticStore, RDM, viewModels: viewModels as AlizarinExports['viewModels'], wasmReady },
    {
      paths: definitionsClient(await loadManifest(), { recordIndex: true }),
      customDatatypes: {
        tm65centrepoint: 'non-localized-string',
        // Arches 7 'reference' datatype: render values as text
        reference: 'non-localized-string',
      },
    }
  );
  const gm = await records.init();
  debug("Alizarin initialized");
  return gm;
}

async function loadAssetList(model: string, gm: typeof graphManager): Promise<LoadedRecord[]> {
  debug("Loading assets for model:", model);
  if (!model) {
    throw new Error("No model provided - add ?model=<model-id> to the URL");
  }
  const rmvm = await gm.loadGraph(model);
  const assets = await rmvm.allSummaries();
  const assetList = await Promise.all(assets.map(async (asset) => ({ asset, meta: await getAssetMetadata(asset) })));
  debug("Assets loaded");
  if (assetList.length === 0) {
    throw new Error("No assets found for model: " + model);
  }
  return assetList;
}

async function getAssetMetadata(asset: LoadedRecord['asset']): Promise<RecordMetadata> {
  return {
    resourceinstanceid: `${await asset.id}`,
    geometry: null,
    location: null,
    title: await asset.getName(true),
  };
}

/** Lists the records under a heading per model; names are set as text because Arches editors type them. */
export async function renderAssets(assetList: LoadedRecord[], assetElement: HTMLElement): Promise<void> {
  const groups = new Map<string, [string, HTMLLIElement][]>();
  for (const { asset, meta } of assetList) {
    const modelName = asset.__.wkrm.modelName;
    if (!groups.has(modelName)) {
      groups.set(modelName, []);
    }
    const link = document.createElement('a');
    link.href = `../asset/?slug=${await asset.getSlug()}&full=true`;
    link.textContent = await asset.getName() || '(untitled)';
    const item = document.createElement('li');
    item.append(link);
    groups.get(modelName)!.push([meta.title, item]);
  }

  for (const [modelName, rows] of groups) {
    const heading = document.createElement('h1');
    heading.textContent = modelName;
    const list = document.createElement('ul');
    rows.sort(([a], [b]) => a ? a.localeCompare(b) : 0);
    for (const [, item] of rows) list.append(item);
    assetElement.append(heading, list);
  }
}

async function setupResourceModelInfo(gm: typeof graphManager): Promise<void> {
  const dfcRegistryElement = document.getElementById('resource-models');
  if (!dfcRegistryElement) return;
  const manifest = await loadManifest();

  const items = await Promise.all(
    Array.from(gm.wkrms).map(async ([modelClassName, wkrm]) => {
      try {
        const res = await fetch(`/${recordIndexPath(manifest, wkrm.graphId)}`);
        debug(`Checking resources for ${modelClassName} (graphId: ${wkrm.graphId}) - response status: ${res.status}`);
        if (!res.ok) return { modelClassName, graphId: wkrm.graphId, hasResources: false };
        const data = await res.json();
        const hasResources = Array.isArray(data) ? data.length > 0 : !!data;
        return { modelClassName, graphId: wkrm.graphId, hasResources };
      } catch {
        return { modelClassName, graphId: wkrm.graphId, hasResources: false };
      }
    })
  );

  const list = document.createElement('ul');
  for (const { modelClassName, graphId, hasResources } of items) {
    const label = document.createElement(hasResources ? 'a' : 'span');
    label.textContent = modelClassName;
    if (hasResources) label.setAttribute('href', `?model=${graphId}`);
    else label.className = 'disabled';
    const item = document.createElement('li');
    item.append(label);
    list.append(item);
  }
  dfcRegistryElement.replaceChildren(list);
}

function formatTimeElements(): void {
  document.querySelectorAll<HTMLTimeElement>('time').forEach(elt => {
    const date = new Date(elt.dateTime);
    elt.innerHTML = date.toLocaleDateString();
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  const gm = await loadGraphManager();
  const { model, publicView } = parseAssetUrlParams();
  const assetList = await loadAssetList(model, gm);

  const assetElement = document.getElementById('asset-overview');
  await Promise.all([
    assetElement && renderAssets(assetList, assetElement),
    setupResourceModelInfo(gm)
  ]);

  formatTimeElements();

  history.pushState({}, "", `?model=${model}&full=${!publicView}`);
}, { once: true });
