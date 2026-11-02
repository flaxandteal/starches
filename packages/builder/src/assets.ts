import fs from "fs";
import { Asset, ModelEntry } from "./types";
import type { IAssetFunctions, GraphConfiguration, PrebuildConfiguration } from "./types";
import { GraphManager, wasmReady } from 'alizarin/inline';
import { brand } from '@starches/contracts';
import { CONFIG_FOLDER, loadSiteFile, SITE_FILE } from '@starches/contracts/node';
import { PermissionManager } from './permissions';
import { normalizeGraphName } from './templates';
import { SlugGenerator } from './slug-generator';
import { MetadataExtractor } from './metadata-extractor';
import { ResourceLoader } from './resource-loader';
import { loadGraphConfigs, type GraphConfig, type GraphConfigs } from './search-definition';
import type { WarningCollector } from './warning-collector';

/** Keys of `graphs` in site config that match no model by id or name, comparing the way build-time matching does. */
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
  private slugGenerator: SlugGenerator;
  private metadataExtractor: MetadataExtractor;
  private resourceLoader: ResourceLoader;

  constructor() {
    this.permissionManager = new PermissionManager();
    this.slugGenerator = new SlugGenerator();
    this.metadataExtractor = new MetadataExtractor(this.slugGenerator, (graphId) => this.graphConfig(graphId));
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
    // The tile order etl writes depends on Alizarin's WASM start-up settling first. The config used to be
    // read asynchronously, which gave it that time; reading the site config is synchronous, so wait for it here.
    await wasmReady;
    const site = loadSiteFile(".");
    if (site.files.length === 0) throw new Error(`no ${SITE_FILE} or ${CONFIG_FOLDER}/ in ${process.cwd()}; run "${brand.cliName} init" first`);
    this.config = site.config as PrebuildConfiguration;
    this.graphs = { models: site.config.models ?? {} };
    this.permissionManager.setPermissions(site.config.permissions ?? {});

    this.graphConfigs = loadGraphConfigs(this.config, this.getModelFiles(), (name) => JSON.parse(
      fs.readFileSync(`prebuild/graphs/resource_models/${name}.json`, "utf8")
    ));
    this.metadataExtractor.setConfig(this.config);

    this.validateGraphReferences();
  }

  private validateGraphReferences() {
    const knownNames = Object.values(this.graphs?.models ?? {}).map(m => m.name);
    if (knownNames.length === 0) return;

    const unrecognised = this.config ? unrecognisedGraphNames(this.config, this.graphs) : [];
    if (unrecognised.length > 0) {
      console.warn(
        `[prebuild] Unrecognised graph name(s) in graphs: ${unrecognised.map(g => `"${g}"`).join(', ')}. ` +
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
