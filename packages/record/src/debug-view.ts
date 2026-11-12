import { renderers } from './alizarin-loader.js';
import { getSiteInstance } from '@starches/core/page';
import { FileItemViewModel } from '@alizarin/filelist';
import { provideRecord, type Asset } from './store.js';
import './w3c-treegrid.js';

interface TreeGridElement extends HTMLElement {
  data: { listItems: string | string[]; nodeObjectsByAlias: Map<string, any>; nodeSkeleton?: Record<string, any> };
}

declare global {
  interface HTMLElementTagNameMap {
    'tree-grid': TreeGridElement;
  }
}

// GeoJSON modal registry — stores GeoJSON data for modal map display
const geojsonRegistry = new Map<string, object>();
let geojsonCounter = 0;

// Shared renderer options (URLs disabled for now)
const RENDERER_OPTIONS = {
  conceptValueToUrl: async () => null,
  domainValueToUrl: async () => null,
  resourceReferenceToUrl: async (rr: any) => await rr.getSlug().then((s: string) => s && `?slug=${s}`),
  geojsonToUrl: async (gfc: any) => {
    const json = await gfc.forJson();
    const id = String(geojsonCounter++);
    geojsonRegistry.set(id, json);
    return `#show-geojson-${id}`;
  },
  extensionToMarkdown: async (vm: any, _depth: number) => {
    if (vm instanceof FileItemViewModel && vm.isImage()) {
      const altText = vm.getAltText();
      const caption = (vm.name || "") + (altText? `: ${altText}` : "");
      return `![${caption}](${vm.url})`;
    }
    return vm && vm.toString();
  }
};

// The map package's record map provides the preview; without it a geometry link does nothing.
async function showGeojson(href: string): Promise<void> {
  const data = geojsonRegistry.get(href.replace('#show-geojson-', ''));
  const instance = getSiteInstance();
  if (data && instance.has('geojsonPreview')) (await instance.get<(geojson: object) => void>('geojsonPreview'))(data);
}

// Build a nested skeleton of the graph definition so the tree-grid
// can show all nodes (including empty ones) in their proper hierarchy.
export function buildNodeSkeleton(modelWrapper: any): Record<string, any> {
  const rootNode = modelWrapper.getRootNode();
  return buildSkeletonForNode(modelWrapper, rootNode.nodeid, new Set());
}

function buildSkeletonForNode(modelWrapper: any, nodeId: string, visited: Set<string>): Record<string, any> {
  if (visited.has(nodeId)) return {};
  visited.add(nodeId);
  const childAliases: string[] = modelWrapper.getChildNodeAliases(nodeId) || [];
  const skeleton: Record<string, any> = {};
  for (const alias of childAliases) {
    const childNodeId = modelWrapper.getNodeIdFromAlias(alias);
    const grandChildren: string[] = modelWrapper.getChildNodeAliases(childNodeId) || [];
    skeleton[alias] = grandChildren.length > 0
      ? buildSkeletonForNode(modelWrapper, childNodeId, visited)
      : {};
  }
  return skeleton;
}

/** The record's full view, for development: every node in a tree grid. */
export async function renderAssetForDebug(asset: Asset): Promise<void> {
  // Alizarin awaits each callback and passes nodeToUrl the node, though its types say synchronous and a string.
  const alizarinRenderer = new renderers.MarkdownRenderer({
    ...RENDERER_OPTIONS,
    nodeToUrl: (node: any) => `@${node.alias}`
  } as unknown as ConstructorParameters<typeof renderers.MarkdownRenderer>[0]);

  let markdown = await alizarinRenderer.render(asset.asset);

  if (Array.isArray(markdown)) {
    markdown = markdown.join("\n\n");
  }

  const returnElt = document.createElement('a');
  returnElt.href = "../asset-list/?model=" + asset.asset.__.wkrm.graphId;
  returnElt.innerText = "List all resources for this model";
  const assetElt = document.getElementById('asset') || document.getElementById('asset-overview');
  if (!assetElt) throw new Error('No #asset or #asset-overview element');
  assetElt.appendChild(returnElt);
  const treegridElt = document.createElement('tree-grid');
  assetElt.appendChild(treegridElt);
  const nodes = asset.asset.__.getNodeObjectsByAlias();

  const nodeObjectsByAlias = asset.asset.__.getNodeObjectsByAlias();
  const nodeSkeleton = buildNodeSkeleton(asset.asset.__);

  treegridElt.data = { listItems: markdown, nodeObjectsByAlias, nodeSkeleton };
  (treegridElt as any).onLinkClick = (link: HTMLAnchorElement) => {
    const href = link.getAttribute('href') || '';
    if (href.startsWith('#show-geojson-')) void showGeojson(href);
  };

  // Delegated click handler for geojson links
  document.body.addEventListener('click', (e) => {
    const link = (e.target as HTMLElement).closest('a[href^="#show-geojson-"]') as HTMLAnchorElement | null;
    if (!link) return;
    e.preventDefault();
    void showGeojson(link.getAttribute('href')!);
  });

  provideRecord(asset, { markdown, nodes, images: [], publicView: false, map: true });
}
