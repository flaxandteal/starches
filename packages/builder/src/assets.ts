import { Asset, ModelEntry } from "./types";
import type { IAssetFunctions, GraphConfiguration, PrebuildConfiguration, FileConfig } from "./types";
import { GraphManager } from 'alizarin/inline';
import { safeJsonParseFile } from './safe-utils';
import { PermissionManager } from './permissions';
import { TemplateManager } from './templates';
import { SlugGenerator } from './slug-generator';
import { MetadataExtractor } from './metadata-extractor';
import { ResourceLoader } from './resource-loader';
import type { WarningCollector } from './warning-collector';

class AssetFunctions implements IAssetFunctions {
  config?: PrebuildConfiguration;
  graphs?: GraphConfiguration;

  // Composed managers
  private permissionManager: PermissionManager;
  private templateManager: TemplateManager;
  private slugGenerator: SlugGenerator;
  private metadataExtractor: MetadataExtractor;
  private resourceLoader: ResourceLoader;

  constructor() {
    this.permissionManager = new PermissionManager();
    this.templateManager = new TemplateManager();
    this.slugGenerator = new SlugGenerator();
    this.metadataExtractor = new MetadataExtractor(this.slugGenerator, this.templateManager);
    this.resourceLoader = new ResourceLoader(this.permissionManager);
  }

  setWarningCollector(collector: WarningCollector) {
    this.metadataExtractor.setWarningCollector(collector);
  }

  getPermittedModels() {
    return this.permissionManager.getPermittedModels();
  }

  getPermittedNodegroups(modelName: string) {
    return this.permissionManager.getPermittedNodegroups(modelName);
  }

  async initialize() {
    this.config = await safeJsonParseFile<PrebuildConfiguration>("prebuild/prebuild.json");
    this.graphs = await safeJsonParseFile<GraphConfiguration>("prebuild/graphs.json");

    const permissions = await safeJsonParseFile(
      this.config.permissionsFile || 'prebuild/permissions.json'
    );
    this.permissionManager.setPermissions(permissions);

    await this.templateManager.initialize(this.config);
    this.metadataExtractor.setConfig(this.config);

    // Validate that graph references in prebuild.json match known model names
    this.validateGraphReferences();
  }

  private validateGraphReferences() {
    const knownNames = new Set(
      Object.values(this.graphs?.models ?? {}).map(m => m.name)
    );
    if (knownNames.size === 0) return;

    const referenced = new Set<string>();
    for (const f of this.config?.filters ?? []) referenced.add(f.graph);
    for (const t of this.config?.thumbnail ?? []) if (t.graph !== '*') referenced.add(t.graph);
    for (const f of this.config?.files ?? []) referenced.add(f.graph);
    for (const key of Object.keys(this.config?.indexTemplates ?? {})) {
      if (key !== '_unknown') referenced.add(key);
    }

    const unrecognised = [...referenced].filter(g => !knownNames.has(g));
    if (unrecognised.length > 0) {
      console.warn(
        `[prebuild] Unrecognised graph name(s) in prebuild.json: ${unrecognised.map(g => `"${g}"`).join(', ')}. ` +
        `Known model names: ${[...knownNames].map(n => `"${n}"`).join(', ')}. ` +
        `These entries will never match any data.`
      );
    }
  }

  shouldIndex(_asset: Asset, _includePrivate: boolean = false) {
    return true;
  }

  async toSlug(title: string, staticAsset: any, prefix: string | undefined): Promise<string> {
    return this.slugGenerator.toSlug(title, staticAsset, prefix);
  }

  async getMeta(asset: any, staticAsset: any, prefix: string | undefined, includePrivate: boolean, displayAsset?: any): Promise<Asset> {
    return this.metadataExtractor.getMeta(asset, staticAsset, prefix, includePrivate, displayAsset);
  }

  getAllFrom(graphManager: GraphManager, filenames: string[], includePrivate: boolean, lazy: boolean = false): AsyncGenerator<any, void, unknown> {
    return this.resourceLoader.getAllFrom(graphManager, filenames, includePrivate, this.getModelFiles(), lazy, this.config?.referenceSources);
  }

  getFilesConfig(graphId: string, modelType: string): FileConfig[] {
    return this.metadataExtractor.getFilesConfig(graphId, modelType);
  }

  getModelFiles(): {[key: string]: ModelEntry} {
    return (this.graphs || {}).models || {};
  }
}

const assetFunctions = new AssetFunctions();

export { assetFunctions };
