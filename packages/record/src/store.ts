import { client, RDM, graphManager, staticStore, staticTypes, viewModels, wasmReady } from './alizarin-loader.js';
import { createRecords, type LoadedRecord } from '@starches/core/alizarin';
import { brand } from '@starches/contracts/runtime';
import { debug, debugWarn, definitionsClient, graphIdForSlug, hasSlugPrefixes, loadManifest, loadPagePlan, getConfig } from '@starches/core/page';
import { renderPlan, type RenderedPage } from '@starches/templates/runtime';
import type { AssetNavigation, AssetRecord, ImageInput } from '@starches/components';
import type { DiscoveredMeta } from '@starches/ros-madair';
import { parseAssetUrlParams } from './asset-config.js';

export type Asset = LoadedRecord;

declare global {
  interface Window {
    alizarinAsset?: Asset;
  }
}

// The record the asset page provider hands to page furniture; null until the first render.
let currentRecord: AssetRecord | null = null;

export function setRecord(record: AssetRecord): void {
  currentRecord = record;
  const page = document.querySelector<HTMLElement & { record?: AssetRecord }>(`${brand.elementPrefix}-asset-page`);
  if (page) page.record = record;
}

export function setNavigation(navigation: AssetNavigation): void {
  if (currentRecord) setRecord({ ...currentRecord, navigation });
}

// The model's page plan drawn for this record, and its record map switch; no content when the build wrote no plan, so the page shows the title and a notice.
async function renderPagePlan(asset: Asset): Promise<{ content?: RenderedPage; map: boolean }> {
  const plan = await loadPagePlan(await loadManifest(), asset.asset.__.wkrm.graphId);
  return plan ? { content: await renderPlan(asset.asset, plan), map: plan.map ?? false } : { map: false };
}

export function provideRecord(asset: Asset, parts: Pick<AssetRecord, 'markdown' | 'nodes' | 'images' | 'publicView' | 'content' | 'map'>): void {
  setRecord({
    id: asset.meta.resourceinstanceid,
    graphId: asset.asset.__.wkrm.graphId,
    title: asset.meta.title,
    location: asset.meta.location,
    geometry: asset.meta.geometry,
    ...parts,
  });
}

export async function extractImageList(imageList: any[]): Promise<ImageInput[]> {
  const images: ImageInput[] = [];
  if (!imageList || imageList.length === 0) return [];

  await Promise.all(imageList.map(async (imageList) => {
    const image = imageList[0];

    if (!image) {
      debugWarn("Missing image", imageList);
      return;
    }

    let caption: string | undefined;
    let copyright: string | undefined;
    try {
      caption = (await imageList._.captions.caption);
      copyright = (await imageList._.copyright.copyright_note.copyright_note_text);
    } catch {
      // caption/copyright nodes may not exist in this graph
    }
    if (copyright) {
      if (!copyright.includes('©')) {
        copyright = '© ' + copyright;
      }
      caption = [(caption || ""), copyright].join(" ");
    }

    let previewUrl: string | undefined;
    try {
      // Try previewUrl baked into the file-list entry by ETL (no graph node needed)
      previewUrl = await image.previewUrl;
    } catch {
      // previewUrl not present in tile data
    }
    if (!previewUrl) {
      try {
        // Fallback: try legacy preview graph node
        const parent = await imageList._;
        if (parent.__has('preview')) {
          previewUrl = await imageList._.preview[0]?.url;
        }
      } catch {
        // preview node not present in this graph
      }
    }

    images.push({
      name: await image.name,
      previewUrl: previewUrl || (await image.url),
      originalUrl: await image.url,
      alt: (await image._file && await image._file.alt_text) || (await image.name),
      type: (await image._file && await image._file.type) || (await image.type),
      caption: caption ?? ''
    });
  }));

  return images;
}

export async function renderPublic(asset: Asset): Promise<void> {
  const nodes = asset.asset.__.getNodeObjectsByAlias();
  const { content, map } = await renderPagePlan(asset);

  const hasImages = await asset.asset.__has('images');
  let imageArray = (await Promise.all(((hasImages ? await asset.asset.images : null) || []).map(async (i: any) => {
    if (!i || !i[0] || !(await i[0])) {
      return null;
    }
    const isPublic = (await i._.visibility).includes("Public");
    const webOrder = await i[0]._file && Number.isInteger(await i[0]._file.index);
    return isPublic && webOrder ? i : null;
  }))).filter(a => a !== null).sort((a: any, b: any) => a[0]._file.index - b[0]._file.index);

  const assetImages = await extractImageList(imageArray);
  provideRecord(asset, { nodes, images: assetImages, publicView: true, content, map });
}

/** The page store: loads the record once with Alizarin and provides it to the page through the asset page's context. */
export class AssetManager {
  private records: ReturnType<typeof createRecords> | null = null;
  private asset: Asset | null = null;

  async initialize(): Promise<void> {
    this.records = createRecords(
      { client, graphManager, staticStore, RDM, viewModels, wasmReady },
      { paths: definitionsClient(await loadManifest()), customDatatypes: { tm65centrepoint: 'non-localized-string' } }
    );
    await this.records.init();
    debug("Alizarin initialized");
  }

  private async loadBySlug(slug: string, records: ReturnType<typeof createRecords>): Promise<Asset> {
    const manifest = await loadManifest();
    if (!hasSlugPrefixes(manifest)) {
      const isMaritime = slug.startsWith('MAR') || slug.startsWith('MAL');
      return records.load(slug, isMaritime ? "MaritimeVessel" : undefined);
    }
    const graphId = graphIdForSlug(manifest, slug);
    const model = Array.from(records.graphManager.wkrms).find(([, wkrm]) => wkrm.graphId === graphId);
    return records.load(slug, model?.[0]);
  }

  async loadAssetFromUrl(): Promise<Asset> {
    const { slug, publicView } = parseAssetUrlParams(await getConfig());
    debug("Loading asset:", slug, "publicView:", publicView);

    if (!this.records) {
      throw new Error("AssetManager not initialized");
    }

    this.asset = await this.loadBySlug(slug, this.records);

    window.alizarinAsset = this.asset;
    debug("Asset loaded and attached to window.alizarinAsset");

    return this.asset;
  }

  // The full view is for development, so its code loads only when it is asked for.
  async render(publicView: boolean): Promise<void> {
    if (!this.asset) {
      throw new Error("No asset loaded");
    }

    if (publicView) await renderPublic(this.asset);
    else await (await import('./debug-view.js')).renderAssetForDebug(this.asset);
  }

  getAsset(): Asset | null {
    return this.asset;
  }

  getGraphManager(): typeof graphManager | null {
    return this.records?.graphManager ?? null;
  }

  /** Names a graph's model for the relations list; undefined before `initialize`. */
  modelNameResolver(): ((graphId: string) => string | undefined) | undefined {
    const gm = this.getGraphManager();
    return gm ? (graphId: string) => {
      for (const wkrm of gm.wkrms.values()) {
        if (wkrm.graphId === graphId) return wkrm.modelName;
      }
    } : undefined;
  }
}

/** Registers the resources the relations engine discovers, so their links resolve to slugs. */
export function registerDiscovered(resources: DiscoveredMeta[]): void {
  for (const r of resources) {
    try {
      const summary = new staticTypes.StaticResourceSummary({
        resourceinstanceid: r.id,
        graph_id: r.graphId,
        name: r.name,
        descriptors: { name: r.name, slug: r.slug },
      });
      staticStore.registry.insert(summary);
    } catch { /* skip if summary creation fails */ }
  }
}
