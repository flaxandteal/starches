import fs from "fs";
import { Asset, ModelEntry } from "./types";
import type { IAssetFunctions, GraphConfiguration, PrebuildConfiguration } from "./types";
import { GraphManager } from 'alizarin/inline';
import { safeJsonParseFile } from './safe-utils';
import { PermissionManager } from './permissions';
import { TemplateManager, normalizeGraphName } from './templates';
import { SlugGenerator } from './slug-generator';
import { MetadataExtractor } from './metadata-extractor';
import { ResourceLoader } from './resource-loader';
import { loadGraphConfigs, type GraphConfig, type GraphConfigs } from './search-definition';
import type { WarningCollector } from './warning-collector';

/** Keys of `graphs` in prebuild.json that match no model by id or name, comparing the way build-time matching does. */
export function unrecognisedGraphNames(config: PrebuildConfiguration, graphs?: GraphConfiguration): string[] {
  const models = graphs?.models ?? {};
  const known = new Set(Object.values(models).map(m => normalizeGraphName(m.name)));
  return Object.keys(config.graphs ?? {}).filter(key => key !== '*' && !models[key] && !known.has(normalizeGraphName(key)));
}

class AssetFunctions implements IAssetFunctions {
  config?: PrebuildConfiguration;
  graphs?: GraphConfiguration;
  graphConfigs?: GraphConfigs;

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
    this.metadataExtractor = new MetadataExtractor(this.slugGenerator, this.templateManager, (graphId) => this.graphConfig(graphId));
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

    this.graphConfigs = loadGraphConfigs(this.config, this.getModelFiles(), (name) => JSON.parse(
      fs.readFileSync(`prebuild/graphs/resource_models/${name}.json`, "utf8")
    ));
    this.templateManager.initialize();
    for (const graphConfig of [...this.graphConfigs.byGraphId.values(), this.graphConfigs.fallback]) {
      if (graphConfig.text.template) this.templateManager.getTemplate(graphConfig.text.template);
    }
    this.metadataExtractor.setConfig(this.config);

    // Validate that graph references in prebuild.json match known model names
    this.validateGraphReferences();
  }

  private validateGraphReferences() {
    const knownNames = Object.values(this.graphs?.models ?? {}).map(m => m.name);
    if (knownNames.length === 0) return;

    const unrecognised = this.config ? unrecognisedGraphNames(this.config, this.graphs) : [];
    if (unrecognised.length > 0) {
      console.warn(
        `[prebuild] Unrecognised graph name(s) in prebuild.json: ${unrecognised.map(g => `"${g}"`).join(', ')}. ` +
        `Known model names: ${knownNames.map(n => `"${n}"`).join(', ')}. ` +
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

  /** The graph's entry in `graphs`, or the `"*"` default. */
  graphConfig(graphId: string): GraphConfig {
    if (!this.graphConfigs) throw new Error("graph config read before initialize()");
    return this.graphConfigs.byGraphId.get(graphId) ?? this.graphConfigs.fallback;
  }

  getModelFiles(): {[key: string]: ModelEntry} {
    return (this.graphs || {}).models || {};
  }
}

const assetFunctions = new AssetFunctions();

export { assetFunctions };
