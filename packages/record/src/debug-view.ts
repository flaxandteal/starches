import { renderers } from './alizarin-loader.js';
import { getSiteInstance } from '@starches/core/page';
import { FileItemViewModel } from '@alizarin/filelist';
import { brand } from '@starches/contracts/runtime';
import { markdownToSafeHtml, type Treegrid, type TreegridData, type TreegridRow } from '@starches/components';
import '@starches/components/treegrid';
import { html, nothing, render } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { provideRecord, type Asset } from './store.js';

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

interface NodeInfo {
  name: string;
  alias: string;
  datatype: string;
}

/** What the full view's row hook draws: a label, the value as markdown (a list for several), and the path the Raw button looks up. */
export interface NodeRowValue {
  label: string;
  markdown?: string | string[];
  empty?: boolean;
  alias: string;
  datatype: string;
  path: string;
}

const isLeaf = (value: unknown) => value == null || value instanceof String || typeof value !== 'object';

/** The record's rendered values as treegrid rows; with `showAll`, the graph's empty nodes too, from the skeleton. `hidden` is whether a closed row holds these. */
export function recordRows(items: unknown, nodes: Map<string, NodeInfo>, skeleton: Record<string, any> | undefined, showAll: boolean, parentPath = '', hidden = false): TreegridRow[] {
  if (!items || typeof items !== 'object') items = {};

  // A list nested in a tile is one row of values, set apart from the [ m / n ] rows of repeated tiles.
  if (Array.isArray(items)) {
    const value: NodeRowValue = { label: '', markdown: items.map(String), alias: '', datatype: '', path: parentPath };
    return [{ value }];
  }

  const entries: [string, unknown][] = Object.entries(items as object).sort((a, b) => a[0].localeCompare(b[0]));
  if (showAll && skeleton) {
    const present = new Set(entries.map(([key]) => key));
    for (const alias of Object.keys(skeleton)) {
      if (!present.has(alias) && !alias.startsWith('__')) entries.push([alias, {}]);
    }
    entries.sort((a, b) => a[0].localeCompare(b[0]));
  }

  const rows: TreegridRow[] = [];
  for (const [key, value] of entries) {
    // Internal keys, such as Alizarin's __clean.
    if (key.startsWith('__')) continue;
    const node = nodes.get(key);
    if (!node) continue;

    const path = parentPath ? `${parentPath}.${key}` : key;
    const childSkeleton = skeleton?.[key];
    const base = { alias: node.alias, datatype: node.datatype };

    if (isLeaf(value)) {
      const leaf: NodeRowValue = { ...base, label: node.name, path, ...(value == null ? { empty: true } : { markdown: `${value}` }) };
      rows.push({ value: leaf });
      continue;
    }

    const empty = Object.keys(value as object).length === 0;
    const hasSkeletonChildren = !!childSkeleton && Object.keys(childSkeleton).length > 0;
    const branch: NodeRowValue = { ...base, label: node.name, path, empty: empty && !hasSkeletonChildren };
    const expanded = !(Array.isArray(value) && value.length > 5) && !empty;
    const hideChildren = hidden || !expanded;
    const children = Array.isArray(value)
      ? value.map((item, m): TreegridRow => {
          const itemPath = `${path}.${m}`;
          const nested = !isLeaf(item);
          const row: NodeRowValue = { ...base, label: `[ ${m + 1} / ${value.length} ]`, path: itemPath, ...(nested ? {} : { markdown: String(item) }) };
          // A repeated tile opens only when every row above it starts open, as in the old grid.
          if (nested) return { value: row, expanded: !hideChildren, children: recordRows(item, nodes, childSkeleton, showAll, itemPath, hideChildren) };
          return { value: row, children: [] };
        })
      : recordRows(value, nodes, childSkeleton, showAll, path, hideChildren);
    rows.push({ value: branch, expanded, children });
  }
  return rows;
}

const COLUMNS = [
  { label: 'Node Name', width: '30%' },
  { label: 'Value' },
  { label: 'Node Alias', width: '30%' },
  { label: 'Data Type' },
  { label: '', width: '4em' },
];

/** Walks the numeric indices in a path through the record's tiles, in sort order, to the alias path and the tile to filter on. */
export function resolvePathIndices(wasmWrapper: any, path: string): { aliasPath: string; filterTileId?: string } {
  const segments = path.replace(/^\./, '').split('.');
  if (!segments.some((s) => /^\d+$/.test(s))) return { aliasPath: path, filterTileId: undefined };

  const aliasSegments: string[] = [];
  let filterTileId: string | undefined;
  for (const seg of segments) {
    if (/^\d+$/.test(seg)) {
      const currentPath = aliasSegments.join('.');
      const list = wasmWrapper.getValuesAtPath(currentPath, filterTileId);
      const allValues: any[] = list.getAllValues?.() ?? [];
      const sorted = [...allValues].sort((a, b) => (a.sortorder ?? Number.MAX_SAFE_INTEGER) - (b.sortorder ?? Number.MAX_SAFE_INTEGER));
      const index = parseInt(seg, 10);
      if (index >= sorted.length) {
        throw new Error(`Index ${index} out of bounds for "${currentPath}" (${sorted.length} tiles)`);
      }
      filterTileId = sorted[index].tileId;
    } else {
      aliasSegments.push(seg);
    }
  }
  return { aliasPath: aliasSegments.join('.'), filterTileId };
}

// Alizarin's WASM hands tile data back as Maps, which JSON.stringify writes as {}.
function mapsToObjects(value: unknown): unknown {
  if (value instanceof Map) return Object.fromEntries([...value].map(([k, v]) => [k, mapsToObjects(v)]));
  if (Array.isArray(value)) return value.map(mapsToObjects);
  return value;
}

/** The tile data stored at a path of the record, as the Raw dialog shows it. */
export function rawValues(asset: Asset, path: string): string {
  try {
    const wasmWrapper = (asset.asset as any).$?.wasmWrapper;
    if (!wasmWrapper) return 'null';
    const { aliasPath, filterTileId } = resolvePathIndices(wasmWrapper, path);
    const allValues: any[] = wasmWrapper.getValuesAtPath(aliasPath, filterTileId).getAllValues?.() ?? [];
    return JSON.stringify(allValues.map((v) => mapsToObjects(v.tileData)), null, 2);
  } catch (e) {
    return `Error: ${(e as Error).message}`;
  }
}

function onValueClick(event: Event): void {
  const link = (event.target as HTMLElement).closest('a[href^="#show-geojson-"]');
  if (!link) return;
  event.preventDefault();
  void showGeojson(link.getAttribute('href')!);
}

/** The full view's page parts around the treegrid: the list link, the show-all and expand-all buttons, and the Raw dialog. */
class FullView {
  private showAll = false;
  private expandedAll = false;
  private raw = { title: '', content: '' };
  private rawTrigger: HTMLElement | null = null;
  // Kept between renders: new data puts every row back as it starts, so opening the Raw dialog would collapse the tree.
  private data: TreegridData;

  constructor(private host: HTMLElement, private asset: Asset, private markdown: unknown, private nodes: Map<string, NodeInfo>, private skeleton: Record<string, any>) {
    this.data = this.rows();
  }

  private rows(): TreegridData {
    return { columns: COLUMNS, rows: recordRows(this.markdown, this.nodes, this.skeleton, this.showAll) };
  }

  update(): void {
    render(this.template(), this.host);
  }

  private dialog(): HTMLDialogElement {
    return this.host.querySelector<HTMLDialogElement>('#raw-modal')!;
  }

  private onShowAll = (): void => {
    this.showAll = !this.showAll;
    this.expandedAll = false;
    this.data = this.rows();
    this.update();
  };

  private onExpandAll = (): void => {
    this.expandedAll = this.host.querySelector<Treegrid>(`${brand.elementPrefix}-treegrid`)!.toggleExpandAll();
    this.update();
  };

  private onRaw = (event: Event, path: string): void => {
    this.rawTrigger = event.currentTarget as HTMLElement;
    this.raw = { title: path, content: rawValues(this.asset, path) };
    this.update();
    this.dialog().showModal();
  };

  private onCloseRaw = (): void => {
    this.dialog().close();
    this.rawTrigger?.focus();
    this.rawTrigger = null;
  };

  // A click on the dialog itself, outside its contents, is a click on the backdrop.
  private onDialogClick = (event: Event): void => {
    if (event.target === event.currentTarget) this.onCloseRaw();
  };

  private renderRow = (row: TreegridRow): unknown[] => {
    const value = row.value as NodeRowValue;
    const { markdown } = value;
    let shown: unknown = nothing;
    if (Array.isArray(markdown)) shown = html`<ul class="value-list">${markdown.map((item) => html`<li>\u2014 ${unsafeHTML(markdownToSafeHtml(item))}</li>`)}</ul>`;
    else if (markdown !== undefined) shown = unsafeHTML(markdownToSafeHtml(markdown));
    else if (value.empty) shown = html`<em>(empty)</em>`;
    return [
      value.label,
      html`<div class="cell-content" @click=${onValueClick}>${shown}</div>`,
      value.alias,
      value.datatype,
      html`<button class="raw-link" type="button" @click=${(event: Event) => this.onRaw(event, value.path)}>Raw</button>`,
    ];
  };

  private template() {
    const graphId = this.asset.asset.__.wkrm.graphId;
    const tag = unsafeStatic(`${brand.elementPrefix}-treegrid`);

    return html`
      <a href=${`../asset-list/?model=${graphId}`}>List all resources for this model</a>
      <button id="toggle-empty-nodes" type="button" @click=${this.onShowAll}>${this.showAll ? 'Hide empty nodes' : 'Show all nodes'}</button>
      <button id="toggle-expand-all" type="button" @click=${this.onExpandAll}>${this.expandedAll ? 'Collapse nodes' : 'Expand all nodes'}</button>
      ${staticHtml`<${tag} .data=${this.data} .renderRow=${this.renderRow}></${tag}>`}
      <dialog id="raw-modal" aria-labelledby="raw-modal-title" @click=${this.onDialogClick}>
        <button id="raw-modal-close" type="button" @click=${this.onCloseRaw}>Close</button>
        <h2 id="raw-modal-title">${this.raw.title || 'Data'}</h2>
        <pre id="raw-modal-content">${this.raw.content}</pre>
      </dialog>
    `;
  }
}

/** The record's full view, for development: every node in a treegrid. */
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

  const assetElt = document.getElementById('asset') || document.getElementById('asset-overview');
  if (!assetElt) throw new Error('No #asset or #asset-overview element');
  const host = document.createElement('div');
  assetElt.appendChild(host);
  const nodes = asset.asset.__.getNodeObjectsByAlias();
  new FullView(host, asset, markdown, nodes, buildNodeSkeleton(asset.asset.__)).update();

  provideRecord(asset, { markdown, nodes, images: [], publicView: false, map: true });
}
