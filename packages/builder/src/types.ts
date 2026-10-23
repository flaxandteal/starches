import type { BuildContext, PrebuildConfig, SourceRecord, IndexEntry as IndexEntryContract } from "@starches/contracts";

interface PrebuildSource {
  resources: string
  public: boolean
  slugPrefix: string
  searchFor?: string[]
  [key: string]: any
}

interface GraphConfiguration {
  models: {[graphId: string]: ModelEntry}
}

interface PrebuildConfiguration extends PrebuildConfig {
  sources: PrebuildSource[]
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

export { Asset, ModelEntry, IndexEntry };
export type { RecordState, RecordContext, RecordStage, AssetMetadata, IAssetFunctions, PrebuildConfiguration, GraphConfiguration, PrebuildSource };
