type GraphManager = typeof import('alizarin').graphManager;

export type RecordMetadata = {
  resourceinstanceid: string;
  geometry: any;
  location: [number, number] | null;
  title: string;
};

export type LoadedRecord = { asset: any; meta: RecordMetadata };

/** The loader's named exports; the WASM loader stays in the site so firewalled sites can swap it. */
export type AlizarinExports = {
  client: { ArchesClientRemoteStatic: new (root: string, paths: any) => any };
  graphManager: GraphManager;
  staticStore: { archesClient: unknown };
  RDM: { archesClient: unknown };
  viewModels: { CUSTOM_DATATYPES: { set(name: string, datatype: string): unknown } };
  wasmReady: Promise<void>;
};

export type RecordsOptions = {
  paths: unknown;
  customDatatypes?: Record<string, string>;
};

type Geometry = { geometry: any; location: [number, number] | null };

function parseJson(value: unknown): any {
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** Geometry and location from the builder's record metadata (JSON strings, as a Map or plain object); bad JSON gives null. */
export function geometryFromMetadata(metadata: unknown): Geometry {
  const get = (key: string) => (metadata instanceof Map ? metadata.get(key) : (metadata as any)?.[key]);
  const location = parseJson(get('location'));
  return {
    geometry: parseJson(get('geometry')),
    location: Array.isArray(location) && location.length === 2 ? (location as [number, number]) : null,
  };
}

/** The metadata is used only without location_data: with it, the builder may have trimmed geometry to a point. */
export function withMetadataFallback(hasLocationData: boolean, current: Geometry, metadata: unknown): Geometry {
  return hasLocationData ? current : geometryFromMetadata(metadata);
}

/** Centre of the first feature: the point itself, or the mean of the polygon ring; null if absent or not WGS84. */
export function extractCentrePoint(geometry: any): [number, number] | null {
  if (!geometry?.features?.[0]?.geometry?.coordinates) {
    return null;
  }

  const geomType = geometry.features[0].geometry.type;
  const coordinates = geometry.features[0].geometry.coordinates;

  if (geomType === 'Point' || !Array.isArray(coordinates[0])) {
    const [lng, lat] = coordinates;
    if (typeof lng !== 'number' || typeof lat !== 'number' || isNaN(lng) || isNaN(lat)) {
      console.warn('[extractCentrePoint] Invalid point coordinates:', coordinates);
      return null;
    }
    return [lng, lat];
  }

  // Some sources omit the outer ring wrapper, giving [[x,y], ...] directly.
  let ring: [number, number][];
  if (Array.isArray(coordinates[0][0])) {
    ring = coordinates[0];
    if (Array.isArray(ring[0]?.[0])) {
      ring = ring.flat() as unknown as [number, number][];
    }
  } else if (typeof coordinates[0][0] === 'number') {
    ring = coordinates;
  } else {
    console.warn('[extractCentrePoint] Unrecognised coordinate structure:', coordinates);
    return null;
  }

  if (ring.length === 0) {
    console.warn('[extractCentrePoint] Empty polygon ring');
    return null;
  }

  const centre = ring.reduce(
    (c: [number, number], p: [number, number]) => {
      c[0] += p[0] / ring.length;
      c[1] += p[1] / ring.length;
      return c;
    },
    [0, 0] as [number, number]
  );

  if (isNaN(centre[0]) || isNaN(centre[1])) {
    console.warn('[extractCentrePoint] Centroid produced NaN from ring:', ring);
    return null;
  }

  if (Math.abs(centre[0]) > 180 || Math.abs(centre[1]) > 90) {
    console.warn('[extractCentrePoint] Coordinates appear projected (not WGS84):', centre);
    return null;
  }

  return centre;
}

async function readGeometry(asset: any, recordMetadata: Map<string, unknown>): Promise<Geometry> {
  let location: [number, number] | null = null;
  let geometry: any = null;

  const hasLocation = await asset.__has('location_data');
  if (hasLocation && await asset.location_data) {
    const locationData = await asset.location_data;

    const geometryData = await locationData.geometry;
    if (Array.isArray(geometryData)) {
      if (await geometryData[0] && await geometryData[0].geospatial_coordinates) {
        geometry = await (await geometryData[0].geospatial_coordinates).forJson();
        location = extractCentrePoint(geometry);
      }

      const lastGeometry = geometryData.length - 1; // Will be the polygon, if one.
      if (await geometryData[lastGeometry] && await geometryData[lastGeometry].geospatial_coordinates) {
        geometry = await (await geometryData[lastGeometry].geospatial_coordinates).forJson();
      }
    } else if (geometryData && await geometryData.geospatial_coordinates) {
      geometry = await (await geometryData.geospatial_coordinates).forJson();
      location = extractCentrePoint(geometry);
    }
  }
  return withMetadataFallback(
    hasLocation && !!await asset.location_data,
    { geometry, location },
    recordMetadata.get(`${await asset.id}`)
  );
}

/** One set-up of the Alizarin static client; `load` returns a record with its id, geometry, centre and title. */
export function createRecords(alizarin: AlizarinExports, { paths, customDatatypes = {} }: RecordsOptions) {
  const { graphManager, staticStore, RDM, viewModels, client } = alizarin;
  // Builder-written record metadata by resource id, kept from the fetch the client already makes.
  const recordMetadata = new Map<string, unknown>();
  let ready: Promise<GraphManager> | null = null;

  async function setUp(): Promise<GraphManager> {
    await alizarin.wasmReady;
    for (const [name, datatype] of Object.entries(customDatatypes)) {
      viewModels.CUSTOM_DATATYPES.set(name, datatype);
    }

    const archesClient = new client.ArchesClientRemoteStatic('', paths);
    const fetchResource = archesClient.getResource.bind(archesClient);
    archesClient.getResource = async (resourceId: string) => {
      const resource = await fetchResource(resourceId);
      recordMetadata.set(resource.resourceinstance.resourceinstanceid, resource.metadata);
      return resource;
    };

    graphManager.archesClient = archesClient;
    staticStore.archesClient = archesClient;
    RDM.archesClient = archesClient;

    await (graphManager as any).initialize({ graphs: null, defaultAllowAllNodegroups: true });
    return graphManager;
  }

  return {
    graphManager,
    init(): Promise<GraphManager> {
      ready ??= setUp();
      return ready;
    },
    async load(slug: string, model?: string): Promise<LoadedRecord> {
      const asset = model
        ? await (await (graphManager as any).get(model)).find(slug, false)
        : await (graphManager as any).getResource(slug, false);
      const { geometry, location } = await readGeometry(asset, recordMetadata);
      return { asset, meta: { resourceinstanceid: `${await asset.id}`, geometry, location, title: await asset.$.getName() } };
    },
  };
}
