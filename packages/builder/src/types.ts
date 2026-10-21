import type { BuildContext, SourceRecord, IndexEntry as IndexEntryContract } from "@starches/contracts";

interface PrebuildSource {
  resources: string
  public: boolean
  slugPrefix: string
  searchFor?: string[]
  [key: string]: any
}

interface PrebuildPaths {
  location: string
  geometry: string
}

const DEFAULT_PREBUILD_PATHS: PrebuildPaths = {
  location: ".location_data.geometry.geospatial_coordinates",
  geometry: ".location_data.geometry.geospatial_coordinates"
};

/**
 * Configuration for a single filter that can be used in Pagefind search
 */
interface FilterConfig {
  /** The name of the filter */
  name: string
  /** The modelClassName of the graph this filter applies to */
  graph: string
  /** Dot-notation path to extract from node data (e.g. ".classification.start_type") */
  path: string
  /** Whether the value is a single item or an array of items */
  type: "single" | "array"
  /** Optional list of all valid options (for frontend UI, even if not in data) */
  options?: string[]
  /** Optional requirement to use dynamic asset instead of (faster) display-rendered static one */
  dynamic?: boolean
  /** Optional default character count to trim the index entries to for free-text search */
  indexCharacters?: number
  /** Optional whether to trim or only warn */
  indexCharactersWarnOnly?: boolean
}

interface FileConfig {
  /** The modelClassName of the graph this file config applies to */
  graph: string
  /** Dot-notation path to the file-list node (e.g. ".images.image_file") */
  node: string
  /** URL prefix - the file's name will be appended to this */
  prefix: string
  /** Sibling nodes on the same tile to rewrite with size subdirectories.
   *  e.g. { "thumbnail": "m240", "preview": "m800" }
   *  Results in: prefix + 'm240/' + entry.name, prefix + 'm800/' + entry.name */
  variants?: {[alias: string]: string}
  /** If set, only rewrite URLs that already start with this prefix */
  matchUrlPrefix?: string
}

interface ThumbnailConfig {
  /** The modelClassName of the graph this filter applies to */
  graph: string
  /** Dot-notation path to extract from node data (e.g. ".classification.start_type") */
  path: string
  /** The value that will be present in the image name to identify the thumbnail */
  identifier?: string[]
}

interface GraphSpecificSettings {
  paths?: {[key: string]: string}
  indexCharacters?: number
  indexCharactersWarnOnly?: boolean
  filters?: Omit<FilterConfig, 'graph'>[]
  thumbnail?: Omit<ThumbnailConfig, 'graph'>[]
  files?: Omit<FileConfig, 'graph'>[]
  indexTemplate?: string
  template?: string
  slugPrefixes?: string[]
}

interface GraphConfiguration {
  models: {[graphId: string]: ModelEntry}
}

interface PrebuildConfiguration {
  indexTemplates: {[mdl: string]: string}
  sources: PrebuildSource[]
  paths?: {[key: string]: string}
  permissionsFile?: string
  customDatatypes?: {[datatype: string]: string}
  filters?: FilterConfig[]
  thumbnail?: ThumbnailConfig[]
  files?: FileConfig[]
  graphSettings?: {[graphId: string]: GraphSpecificSettings}
  /** Business data files to preload as summaries for resource-instance name resolution */
  referenceSources?: string[]
  maxGeometryStringLength?: number
  /** Index records that have no resourceinstanceid instead of failing the build. */
  allowMissingIds?: boolean
  /** Global FGB carries only hash, regcode, category and filters; cards load from the Pagefind fragment. */
  slimFgb?: boolean
  [key: string]: any
}

class IndexEntry implements IndexEntryContract {
  loc: Array<number>
  hash: string
  regcode: number
  id: string | null
  slug: string
  category: string | null

  constructor(loc: Array<number>, hash: string, regcode: number, id: string | null, slug: string, category: string | null = null) {
    this.loc = loc;
    this.hash = hash;
    this.regcode = regcode;
    this.id = id;
    this.slug = slug;
    this.category = category;
  }
};

interface AssetMetadata {
  resourceinstanceid: string
  graphid: string
  geometry?: string
  location?: string
  title: string
  slug: string
  designations: string
  scopes: string
  registries: string
  [key: string]: string | undefined
}

class Asset {
  meta: AssetMetadata;
  content: string;
  slug: string;
  type: string;

  constructor(resourceinstanceid: string, graphid: string, geometry: object | null, location: object | null, title: string, slug: string, content: string, type: string, scopes: string[]) {
    this.meta = {
      resourceinstanceid,
      graphid,
      geometry: geometry ? JSON.stringify(geometry) : undefined,
      location: location ? JSON.stringify(location) : undefined,
      title,
      slug,
      designations: "[]",
      scopes: JSON.stringify(scopes),
      registries: "[]"
    };
    this.content = content;
    this.slug = slug;
    this.type = type;
  }
};

class ModelEntry {
  name: string
  resources: {[key: string]: string}

  constructor(name: string, resources: {[key: string]: string}) {
    this.name = name;
    this.resources = resources || [];
  }
}

interface IAssetFunctions {
  getMeta(asset: any, staticAsset: any, prefix: string | undefined, includePrivate: boolean): Promise<Asset>;
  toSlug(title: string, staticAsset: any, prefix: string | undefined): Promise<string>;
  initialize(): Promise<void>;
}

/** One record travelling through the per-record stages, with the live Alizarin instance it came from. */
interface RecordState extends SourceRecord {
  resource: any
  asset: any
  /** The `processAsset` tracing span. */
  span: any
  /** Set by the meta stage. */
  meta?: Asset
  /** Set by the attach-meta stage: the record as written to disk. */
  serial?: string
}

interface RecordContext extends BuildContext {
  resourcePrefix: string | undefined
  siteDir: string
}

/** Like the contracts `Stage`, over a record that carries its live instance. */
type RecordStage = (state: RecordState, ctx: RecordContext) => Promise<RecordState | null>;

export { Asset, ModelEntry, IndexEntry, DEFAULT_PREBUILD_PATHS };
export type { RecordState, RecordContext, RecordStage, AssetMetadata, IAssetFunctions, PrebuildConfiguration, GraphConfiguration, GraphSpecificSettings, PrebuildSource, PrebuildPaths, FilterConfig, FileConfig };
